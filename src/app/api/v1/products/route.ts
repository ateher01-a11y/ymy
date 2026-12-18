import { after } from "next/server";
import { pingIndexNow } from "@/lib/indexnow";
import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { ApiError, authenticate, handle, invalid, page, readJson } from "@/lib/api/auth";
import { productOut } from "@/lib/api/serialize";
import { db } from "@/lib/db";
import { SELLER_TYPES } from "@/lib/roles";
import { productIn } from "@/lib/api/schemas";


/** Own products, newest first. */
export const GET = handle(async (request: Request) => {
  const me = await authenticate(request, "read");
  const { take, skip, limit, offset } = page(new URL(request.url));
  const where = { companyId: me.companyId };
  const [items, total] = await Promise.all([
    db.product.findMany({ where, include: { priceTiers: { orderBy: { minQty: "asc" } }, category: true }, orderBy: { updatedAt: "desc" }, take, skip }),
    db.product.count({ where }),
  ]);
  return Response.json({ data: items.map(productOut), total, limit, offset });
});

/** Create or replace a product by SKU (idempotent upsert). */
export const POST = handle(async (request: Request) => {
  const me = await authenticate(request, "write");
  const company = await db.company.findUniqueOrThrow({ where: { id: me.companyId } });
  if (!SELLER_TYPES.includes(company.type)) throw new ApiError(403, "not_a_seller", "Only manufacturers, suppliers and platforms list products");
  const parsed = productIn.safeParse(await readJson(request));
  if (!parsed.success) invalid(parsed.error.issues);
  const d = parsed.data;
  const category = await db.category.findUnique({ where: { slug: d.category } });
  if (!category) throw new ApiError(422, "unknown_category", `Category slug "${d.category}" does not exist; GET /api/v1/catalog/categories`);
  const loc = (v: string | Record<string, string> | undefined) => (v === undefined ? undefined : typeof v === "string" ? { en: v } : v);
  const tiers = d.priceTiers.sort((a, b) => a.minQty - b.minQty).map((t) => ({ minQty: new Prisma.Decimal(t.minQty), price: new Prisma.Decimal(t.price), incoterm: d.incoterms[0] }));
  const data = {
    name: loc(d.name)!,
    description: loc(d.description) ?? Prisma.JsonNull,
    categoryId: category.id,
    brand: d.brand ?? null,
    originCountry: d.origin,
    unit: d.unit,
    currency: d.currency,
    moq: new Prisma.Decimal(d.moq),
    leadTimeDays: d.leadTimeDays ?? null,
    incoterms: d.incoterms,
    attributes: d.attributes ?? [],
    certificates: d.certificates ?? [],
    published: d.published ?? true,
    hsCode: d.hsCode ?? null,
    capacityMonth: d.capacityMonth != null ? new Prisma.Decimal(d.capacityMonth) : null,
    capacityMaxMonth: d.capacityMaxMonth != null ? new Prisma.Decimal(Math.max(d.capacityMaxMonth, d.capacityMonth ?? 0)) : null,
    capacityRampDays: d.capacityRampDays ?? null,
    ...(d.stock !== undefined ? { stock: new Prisma.Decimal(d.stock), stockUpdatedAt: new Date() } : {}),
  };
  const existing = await db.product.findUnique({ where: { companyId_sku: { companyId: me.companyId, sku: d.sku } } });
  const saved = await db.$transaction(async (tx) => {
    if (existing) {
      await tx.priceTier.deleteMany({ where: { productId: existing.id } });
      return tx.product.update({ where: { id: existing.id }, data: { ...data, priceTiers: { create: tiers } }, include: { priceTiers: true, category: true } });
    }
    const slug = `${d.sku.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50) || "item"}-${randomBytes(3).toString("hex")}`;
    return tx.product.create({ data: { ...data, sku: d.sku, slug, companyId: me.companyId, priceTiers: { create: tiers } }, include: { priceTiers: true, category: true } });
  });
  if (saved.published) after(() => pingIndexNow([`/products/${saved.slug}`]));
  return Response.json({ data: productOut(saved) }, { status: existing ? 200 : 201 });
});
