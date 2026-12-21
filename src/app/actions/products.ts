"use server";

import { after } from "next/server";
import { pingIndexNow } from "@/lib/indexnow";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Incoterm, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { countryCodes } from "@/lib/countries";
import { hasLocale } from "@/lib/i18n";
import { site } from "@/config/site";

export type ProductFormState = { error?: "invalid" | "unauthorized" | "notSeller" | "skuTaken"; issues?: string[] };

const SELLER_TYPES = ["MANUFACTURER", "SUPPLIER", "PLATFORM"];

const num = z.coerce.number().positive();

const productSchema = z.object({
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(8000).optional(),
  brand: z.string().trim().max(100).optional(),
  categoryId: z.string().min(1),
  originCountry: z.string().refine((c) => countryCodes.includes(c)),
  unit: z.string().trim().min(1).max(20),
  currency: z.string().refine((c) => (site.currencies as readonly string[]).includes(c)),
  moq: num,
  leadTimeDays: z.coerce.number().int().min(0).max(730).optional(),
  sku: z.string().trim().max(100).optional(),
  stock: z.coerce.number().min(0).optional(),
  promoPercent: z.coerce.number().int().min(1).max(90).optional(),
  promoUntil: z.iso.date().optional(),
  unitWeightKg: z.coerce.number().positive().max(1e7).optional(),
  unitVolumeM3: z.coerce.number().positive().max(1e6).optional(),
  hsCode: z.string().regex(/^\d{4,10}$/).optional(),
  cargoClass: z.enum(["GENERAL", "DANGEROUS", "REEFER", "OVERSIZE"]).optional(),
  capacityMonth: z.coerce.number().positive().max(1e12).optional(),
  capacityMaxMonth: z.coerce.number().positive().max(1e12).optional(),
  capacityRampDays: z.coerce.number().int().min(0).max(1000).optional(),
  incoterms: z.array(z.enum(Incoterm)).min(1),
  tiers: z.array(z.object({ minQty: num, price: num })).min(1),
  attributes: z.array(z.object({ key: z.string().trim().min(1).max(80), value: z.string().trim().min(1).max(200) })),
  certificates: z.array(z.string().trim().min(1).max(80)),
  images: z.array(z.url({ protocol: /^https?$/ }).max(500)).max(10),
  published: z.boolean(),
});

const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

/** ASCII slug (URLs and redirect headers stay plain), with a random suffix so names may repeat. */
function slugify(text: string) {
  const base = text
    .toLowerCase()
    .replace(/[а-яё]/g, (ch) => CYR[ch] ?? "")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "product"}-${randomBytes(3).toString("hex")}`;
}

/** Reads the product form: repeated fields like tierQty[]/tierPrice[] and attrKey[]/attrValue[]. */
function readForm(formData: FormData) {
  const all = (k: string) => formData.getAll(k).map(String);
  const tiersQty = all("tierQty");
  const tiersPrice = all("tierPrice");
  const attrKeys = all("attrKey");
  const attrValues = all("attrValue");
  const opt = (k: string) => {
    const v = String(formData.get(k) ?? "").trim();
    return v === "" ? undefined : v;
  };
  return {
    name: String(formData.get("name") ?? ""),
    description: opt("description"),
    brand: opt("brand"),
    categoryId: String(formData.get("categoryId") ?? ""),
    originCountry: String(formData.get("originCountry") ?? ""),
    unit: String(formData.get("unit") ?? ""),
    currency: String(formData.get("currency") ?? ""),
    moq: formData.get("moq"),
    leadTimeDays: opt("leadTimeDays"),
    sku: opt("sku"),
    stock: opt("stock"),
    promoPercent: opt("promoPercent"),
    promoUntil: opt("promoUntil"),
    unitWeightKg: opt("unitWeightKg"),
    unitVolumeM3: opt("unitVolumeM3"),
    hsCode: opt("hsCode"),
    cargoClass: opt("cargoClass"),
    capacityMonth: opt("capacityMonth"),
    capacityMaxMonth: opt("capacityMaxMonth"),
    capacityRampDays: opt("capacityRampDays"),
    incoterms: all("incoterms"),
    tiers: tiersQty
      .map((q, i) => ({ minQty: q, price: tiersPrice[i] }))
      .filter((t) => String(t.minQty).trim() !== "" || String(t.price ?? "").trim() !== ""),
    attributes: attrKeys.map((key, i) => ({ key, value: attrValues[i] ?? "" })).filter((a) => a.key.trim() || a.value.trim()),
    certificates: String(formData.get("certificates") ?? "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean),
    // Photo links, one per line (spaces and commas also separate them).
    images: String(formData.get("images") ?? "")
      .split(/[\s,]+/)
      .map((u) => u.trim())
      .filter(Boolean),
    published: formData.get("published") === "on",
  };
}

export async function saveProduct(_prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
  const lang = String(formData.get("lang") ?? "en");
  const locale = hasLocale(lang) ? lang : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login`);

  const company = user.memberships[0]?.company;
  if (!company || !SELLER_TYPES.includes(company.type)) return { error: "notSeller" };

  const parsed = productSchema.safeParse(readForm(formData));
  if (!parsed.success) return { error: "invalid", issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const d = parsed.data;

  const productId = String(formData.get("productId") ?? "");
  const existing = productId ? await db.product.findUnique({ where: { id: productId } }) : null;
  if (productId && (!existing || existing.companyId !== company.id)) return { error: "unauthorized" };

  // Texts are stored per language: editing in one language keeps the others.
  const name = { ...((existing?.name as Record<string, string>) ?? {}), [locale]: d.name };
  const description = d.description
    ? { ...((existing?.description as Record<string, string>) ?? {}), [locale]: d.description }
    : (existing?.description ?? Prisma.JsonNull);

  const data = {
    name,
    description,
    brand: d.brand ?? null,
    categoryId: d.categoryId,
    originCountry: d.originCountry,
    unit: d.unit,
    currency: d.currency,
    moq: new Prisma.Decimal(d.moq),
    leadTimeDays: d.leadTimeDays ?? null,
    sku: d.sku ?? null,
    // Stock typed by hand; ERP/API updates overwrite it.
    ...(d.stock === undefined
      ? { stock: null, stockUpdatedAt: null }
      : existing?.stock != null && Number(existing.stock) === d.stock
        ? {}
        : { stock: new Prisma.Decimal(d.stock), stockUpdatedAt: new Date() }),
    promoPercent: d.promoPercent ?? null,
    unitWeightKg: d.unitWeightKg ? new Prisma.Decimal(d.unitWeightKg) : null,
    unitVolumeM3: d.unitVolumeM3 ? new Prisma.Decimal(d.unitVolumeM3) : null,
    hsCode: d.hsCode ?? null,
    cargoClass: d.cargoClass ?? null,
    capacityMonth: d.capacityMonth ? new Prisma.Decimal(d.capacityMonth) : null,
    capacityMaxMonth: d.capacityMaxMonth ? new Prisma.Decimal(Math.max(d.capacityMaxMonth, d.capacityMonth ?? 0)) : null,
    capacityRampDays: d.capacityRampDays ?? null,
    // The promotion runs through the whole last day.
    promoUntil: d.promoUntil && d.promoPercent ? new Date(`${d.promoUntil}T23:59:59Z`) : null,
    incoterms: d.incoterms,
    attributes: d.attributes,
    certificates: d.certificates,
    images: d.images,
    published: d.published,
  };
  const tiers = d.tiers
    .sort((a, b) => a.minQty - b.minQty)
    .map((t) => ({ minQty: new Prisma.Decimal(t.minQty), price: new Prisma.Decimal(t.price), incoterm: d.incoterms[0] }));

  if (d.sku) {
    const clash = await db.product.findFirst({ where: { companyId: company.id, sku: d.sku, ...(existing ? { id: { not: existing.id } } : {}) } });
    if (clash) return { error: "skuTaken" };
  }
  const saved = await db.$transaction(async (tx) => {
    if (existing) {
      await tx.priceTier.deleteMany({ where: { productId: existing.id } });
      return tx.product.update({ where: { id: existing.id }, data: { ...data, priceTiers: { create: tiers } } });
    }
    return tx.product.create({
      data: { ...data, slug: slugify(d.name), companyId: company.id, priceTiers: { create: tiers } },
    });
  });

  if (saved.published) after(() => pingIndexNow([`/products/${saved.slug}`, `/companies/${saved.companyId}`]));
  redirect(`/${locale}/products/${saved.slug}`);
}

export async function deleteProduct(formData: FormData) {
  const lang = String(formData.get("lang") ?? "en");
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const id = String(formData.get("productId") ?? "");
  if (company) await db.product.deleteMany({ where: { id, companyId: company.id } });
  redirect(`/${lang}/account/products`);
}
