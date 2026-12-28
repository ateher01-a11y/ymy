"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { countryCodes } from "@/lib/countries";
import { PAYMENT_METHODS } from "@/lib/pricing";
import { site } from "@/config/site";

const optNum = z.preprocess((v) => (v === "" || v == null ? undefined : String(v).replace(",", ".")), z.coerce.number().min(0).optional());
const optText = (max: number) => z.preprocess((v) => (String(v ?? "").trim() === "" ? undefined : String(v).trim()), z.string().max(max).optional());
const days = z.array(z.coerce.number().int().min(1).max(7));

const termsSchema = z.object({
  paymentMethods: z.array(z.enum(PAYMENT_METHODS)),
  deferDays: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(1).max(365).optional()),
  termsCurrency: z.string().refine((c) => (site.currencies as readonly string[]).includes(c)),
  minOrder: optNum,
  deliveryCost: optText(300),
  freeDeliveryFrom: optNum,
  orderDays: days,
  orderCutoff: optText(20),
  deliveryDays: days,
  deliveryRegions: z.array(z.string().refine((c) => countryCodes.includes(c))),
  returnPolicy: optText(3000),
  discounts: z.array(z.object({ from: z.number().positive(), percent: z.number().positive().max(90) })),
  regularOffer: optText(1000),
  awards: z.array(z.string().trim().min(1).max(120)).max(20),
  priceFileUrl: z.preprocess((v) => (String(v ?? "").trim() === "" ? undefined : String(v).trim()), z.url().max(500).optional()),
  inventorySystem: optText(100),
  logoUrl: z.preprocess((v) => (String(v ?? "").trim() === "" ? undefined : String(v).trim()), z.url().max(500).optional()),
});

/** Supplier's conditions of work from Account → Conditions of work. */
export async function saveTerms(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships.find((x) => ["owner", "admin"].includes(x.role));
  if (!m) redirect(`/${lang}/account/terms?error=rights`);

  const froms = fd.getAll("discountFrom").map(String);
  const pcts = fd.getAll("discountPercent").map(String);
  const parsed = termsSchema.safeParse({
    paymentMethods: fd.getAll("paymentMethods").map(String),
    deferDays: String(fd.get("deferDays") ?? ""),
    termsCurrency: String(fd.get("termsCurrency") ?? ""),
    minOrder: fd.get("minOrder"),
    deliveryCost: fd.get("deliveryCost"),
    freeDeliveryFrom: fd.get("freeDeliveryFrom"),
    orderDays: fd.getAll("orderDays").map(String),
    orderCutoff: fd.get("orderCutoff"),
    deliveryDays: fd.getAll("deliveryDays").map(String),
    deliveryRegions: fd.getAll("deliveryRegions").map(String),
    returnPolicy: fd.get("returnPolicy"),
    discounts: froms
      .map((f, i) => ({ from: Number(f.replace(",", ".")), percent: Number((pcts[i] ?? "").replace(",", ".")) }))
      .filter((d) => d.from || d.percent),
    regularOffer: fd.get("regularOffer"),
    awards: String(fd.get("awards") ?? "").split(/\n|;/).map((x) => x.trim()).filter(Boolean),
    priceFileUrl: fd.get("priceFileUrl"),
    inventorySystem: fd.get("inventorySystem"),
    logoUrl: fd.get("logoUrl"),
  });
  if (!parsed.success) redirect(`/${lang}/account/terms?error=${encodeURIComponent(parsed.error.issues[0]?.path.join(".") ?? "invalid")}`);
  const d = parsed.data;
  await db.company.update({
    where: { id: m.companyId },
    data: {
      paymentMethods: d.paymentMethods,
      deferDays: d.paymentMethods.includes("DEFERRED") ? (d.deferDays ?? null) : null,
      termsCurrency: d.termsCurrency,
      minOrder: d.minOrder ?? null,
      deliveryCost: d.deliveryCost ?? null,
      freeDeliveryFrom: d.freeDeliveryFrom ?? null,
      orderDays: [...new Set(d.orderDays)].sort(),
      orderCutoff: d.orderCutoff ?? null,
      deliveryDays: [...new Set(d.deliveryDays)].sort(),
      deliveryRegions: d.deliveryRegions,
      returnPolicy: d.returnPolicy ?? null,
      discounts: d.discounts.length ? d.discounts.sort((a, b) => a.from - b.from) : Prisma.JsonNull,
      regularOffer: d.regularOffer ?? null,
      awards: d.awards,
      priceFileUrl: d.priceFileUrl ?? null,
      inventorySystem: d.inventorySystem ?? null,
      logoUrl: d.logoUrl ?? null,
    },
  });
  revalidatePath("/", "layout");
  redirect(`/${lang}/account/terms?saved=1`);
}
