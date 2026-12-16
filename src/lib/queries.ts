import "server-only";
import { connection } from "next/server";
import type { Incoterm, TransportMode } from "@prisma/client";
import { db } from "@/lib/db";
import type { Rates } from "@/lib/money";

// All reads here are fresh per request (marketplace data changes constantly).
// Callers render them inside <Suspense>.

export async function getRates(): Promise<Rates> {
  await connection();
  const rows = await db.currencyRate.findMany();
  return Object.fromEntries(rows.map((r) => [r.quote, Number(r.perUsd)]));
}

export async function getCategories() {
  await connection();
  return db.category.findMany({
    where: { parentId: null },
    orderBy: { sort: "asc" },
    include: { _count: { select: { products: true } } },
  });
}

export type ProductFilter = { categorySlug?: string; q?: string; origin?: string; incoterm?: string; take?: number };

export async function getProducts(opts: ProductFilter = {}) {
  await connection();
  // Full-text-ish search over every language of the name and the brand.
  let ids: string[] | undefined;
  if (opts.q?.trim()) {
    const like = `%${opts.q.trim()}%`;
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE published AND (name::text ILIKE ${like} OR coalesce(brand, '') ILIKE ${like})`;
    ids = rows.map((r) => r.id);
  }
  return db.product.findMany({
    where: {
      published: true,
      company: { blocked: false },
      ...(ids ? { id: { in: ids } } : {}),
      ...(opts.categorySlug ? { category: { slug: opts.categorySlug } } : {}),
      ...(opts.origin ? { originCountry: opts.origin } : {}),
      ...(opts.incoterm ? { incoterms: { has: opts.incoterm as Incoterm } } : {}),
    },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } },
    orderBy: { createdAt: "desc" },
    take: opts.take,
  });
}

export async function getProductBySlug(slug: string) {
  await connection();
  return db.product.findUnique({
    where: { slug },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } },
  });
}

/** Routes that start in the product's country of origin: a first answer to "how do I get it". */
export async function getRoutesFrom(country: string, take = 4) {
  await connection();
  return db.logisticsOffer.findMany({
    where: { originCountry: country, active: true },
    include: { carrier: true },
    orderBy: [{ hot: "desc" }, { price: "asc" }],
    take,
  });
}

export async function getOriginCountries() {
  await connection();
  const rows = await db.product.findMany({ where: { published: true }, select: { originCountry: true }, distinct: ["originCountry"] });
  return rows.map((r) => r.originCountry);
}

export async function getOpenRfqs(take?: number) {
  await connection();
  return db.rfq.findMany({
    where: { status: "OPEN", closesAt: { gt: new Date() }, buyer: { blocked: false } },
    include: { buyer: true, category: true, _count: { select: { bids: true } } },
    orderBy: { closesAt: "asc" },
    take,
  });
}

export type LogisticsFilter = { hotOnly?: boolean; take?: number; mode?: string; from?: string; to?: string };

export async function getLogisticsOffers(opts: LogisticsFilter = {}) {
  await connection();
  return db.logisticsOffer.findMany({
    where: {
      active: true,
      carrier: { blocked: false },
      ...(opts.hotOnly ? { hot: true } : {}),
      ...(opts.mode ? { mode: opts.mode as TransportMode } : {}),
      ...(opts.from ? { originCountry: opts.from } : {}),
      ...(opts.to ? { destCountry: opts.to } : {}),
    },
    include: { carrier: true },
    orderBy: [{ hot: "desc" }, { departsAt: "asc" }],
    take: opts.take,
  });
}

export async function getRouteCountries() {
  await connection();
  const rows = await db.logisticsOffer.findMany({ where: { active: true }, select: { originCountry: true, destCountry: true } });
  return {
    from: [...new Set(rows.map((r) => r.originCountry))],
    to: [...new Set(rows.map((r) => r.destCountry))],
  };
}

export async function getStats() {
  await connection();
  const [products, companies, routes] = await Promise.all([
    db.product.count({ where: { published: true } }),
    db.company.count({ where: { verified: true } }),
    db.logisticsOffer.count(),
  ]);
  return { products, companies, routes };
}

/** Selling companies (manufacturers, suppliers, platforms) with their product counts. */
export async function getSuppliers(opts: { q?: string; take?: number } = {}) {
  await connection();
  return db.company.findMany({
    where: {
      type: { in: ["MANUFACTURER", "SUPPLIER", "PLATFORM"] },
      blocked: false,
      ...(opts.q?.trim() ? { name: { contains: opts.q.trim(), mode: "insensitive" as const } } : {}),
    },
    include: { _count: { select: { products: { where: { published: true } } } } },
    orderBy: [{ verified: "desc" }, { dealsDone: "desc" }, { name: "asc" }],
    take: opts.take,
  });
}

/** Brands: the product's own brand, or the manufacturer's name for its own goods. */
export async function getBrands() {
  await connection();
  const rows = await db.product.findMany({
    where: { published: true, company: { blocked: false } },
    select: { brand: true, company: { select: { name: true, type: true, logoUrl: true } } },
  });
  const map = new Map<string, { name: string; count: number; logoUrl: string | null }>();
  for (const r of rows) {
    const name = r.brand?.trim() || (r.company.type === "MANUFACTURER" ? r.company.name : "");
    if (!name) continue;
    const e = map.get(name) ?? { name, count: 0, logoUrl: r.brand ? null : r.company.logoUrl };
    e.count++;
    map.set(name, e);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Products of one brand (same rule as getBrands). */
export async function getProductsByBrand(brand: string) {
  await connection();
  return db.product.findMany({
    where: {
      published: true,
      company: { blocked: false },
      OR: [{ brand: { equals: brand, mode: "insensitive" } }, { brand: null, company: { name: brand, type: "MANUFACTURER" } }],
    },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } },
    orderBy: { createdAt: "desc" },
  });
}

/** Best sellers: products with the most bids and deals behind them, newest first as a tie-break. */
export async function getHits(take = 12) {
  await connection();
  const products = await db.product.findMany({
    where: { published: true, company: { blocked: false } },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } }, _count: { select: { rfqs: true, dealItems: true } } },
    orderBy: { createdAt: "desc" },
  });
  return products
    .sort((a, b) => b._count.dealItems - a._count.dealItems || b._count.rfqs - a._count.rfqs || b.company.dealsDone - a.company.dealsDone)
    .slice(0, take);
}

export async function getCoverage() {
  await connection();
  const [origins, routes, companies] = await Promise.all([
    db.product.findMany({ where: { published: true }, select: { originCountry: true }, distinct: ["originCountry"] }),
    db.logisticsOffer.findMany({ where: { active: true }, select: { originCountry: true, destCountry: true } }),
    db.company.count({ where: { blocked: false } }),
  ]);
  const countries = new Set([...origins.map((o) => o.originCountry), ...routes.flatMap((r) => [r.originCountry, r.destCountry])]);
  return { countries: [...countries].sort(), routes: routes.length, companies };
}

/** Products with a running promotion, biggest discount first. */
export async function getPromos(take?: number) {
  await connection();
  return db.product.findMany({
    where: {
      published: true,
      company: { blocked: false },
      promoPercent: { gt: 0 },
      OR: [{ promoUntil: null }, { promoUntil: { gt: new Date() } }],
    },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } },
    orderBy: [{ promoPercent: "desc" }, { createdAt: "desc" }],
    take,
  });
}
