import { randomBytes } from "node:crypto";
import { Prisma, type CompanyType } from "@prisma/client";
import { dbAll as db } from "@/lib/db";

/** The tests write rows, so they only run on a database whose name says it is for tests. */
if (!/\/[\w-]*test[\w-]*(\?|$)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Tests need a separate database with \"test\" in its name (DATABASE_URL)");

export { db };
export const uid = () => randomBytes(5).toString("hex");
export const D = (n: number) => new Prisma.Decimal(n);

export const company = (type: CompanyType = "SUPPLIER", extra: Partial<Prisma.CompanyUncheckedCreateInput> = {}) =>
  db.company.create({ data: { type, name: `Test ${uid()}`, country: "DE", verified: true, ...extra } });

export async function product(companyId: string, tiers: [number, number][], extra: Partial<Prisma.ProductUncheckedCreateInput> = {}) {
  const category = await db.category.upsert({ where: { slug: "test" }, create: { slug: "test", name: { en: "Test" } }, update: {} });
  return db.product.create({
    data: {
      companyId, categoryId: category.id, slug: `p-${uid()}`, name: { en: "Steel rebar" }, originCountry: "DE", currency: "USD", unit: "t", moq: D(tiers[0][0]), published: true, sku: uid(),
      priceTiers: { create: tiers.map(([minQty, price]) => ({ minQty: D(minQty), price: D(price), incoterm: "FCA" as const })) },
      ...extra,
    },
    include: { priceTiers: true },
  });
}

export async function apiKey(companyId: string, limits: { maxOrderUsd?: number; dailyUsd?: number } = {}) {
  return db.apiKey.create({ data: { companyId, name: "test", prefix: "test", keyHash: uid() + uid(), scopes: ["read", "order"], maxOrderUsd: limits.maxOrderUsd ?? null, dailyUsd: limits.dailyUsd ?? null } });
}

export const rfq = (buyerId: string, extra: Partial<Prisma.RfqUncheckedCreateInput> = {}) =>
  db.rfq.create({ data: { buyerId, slug: `r-${uid()}`, title: "Rebar 100 t", quantity: D(100), unit: "t", destination: "Hamburg", destCountry: "DE", currency: "USD", closesAt: new Date(Date.now() + 86_400_000), format: "OPEN_AUCTION", ...extra } });

export const bid = (unitPrice: number) => ({
  unitPrice, currency: "USD", incoterm: "DAP" as const, leadTimeDays: 10, paymentTerms: "100% after delivery", originCountry: "DE", items: [], deliveryOptions: [],
});
