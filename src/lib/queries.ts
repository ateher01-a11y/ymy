import "server-only";
import { slugBase } from "@/lib/slug";
import { connection } from "next/server";
import { Prisma, type Incoterm, type TransportMode } from "@prisma/client";
import { db } from "@/lib/db";
import type { Rates } from "@/lib/money";
import { queryTerms } from "@/lib/search-terms";
import { goodsTree, inCategory, productCounts } from "@/lib/goods";

// All reads here are fresh per request (marketplace data changes constantly).
// Callers render them inside <Suspense>.

export async function getRates(): Promise<Rates> {
  await connection();
  const rows = await db.currencyRate.findMany();
  return Object.fromEntries(rows.map((r) => [r.quote, Number(r.perUsd)]));
}

/** Sections of the catalog; the counts include every product of the groups and goods below. */
export async function getCategories() {
  await connection();
  const [tree, counts] = await Promise.all([goodsTree(), productCounts()]);
  return tree.sections.map((c) => ({ ...c, _count: { products: counts.get(c.slug) ?? 0 } }));
}

export type ProductFilter = { categorySlug?: string; q?: string; origin?: string; incoterm?: string; companyId?: string; hs?: string; promo?: boolean; newDays?: number; take?: number };

export async function getProducts(opts: ProductFilter = {}) {
  await connection();
  // Full-text-ish search over every language of the name, the brand and the seller's SKU.
  let ids: string[] | undefined;
  if (opts.q?.trim()) {
    // Every word of the query, or one of its equivalents (grades in other standards), in the name, characteristics, brand or SKU.
    const hay = Prisma.sql`translate(lower(name::text || ' ' || coalesce(attributes::text, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(sku, '')), 'ё', 'е')`;
    const terms = queryTerms(opts.q);
    const cond = terms.map((alts) => Prisma.sql`(${Prisma.join(alts.map((w) => Prisma.sql`${hay} LIKE ${`%${w.replace(/[\\%_]/g, "\\$&")}%`}`), " OR ")})`);
    const rows = cond.length
      ? await db.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE published AND ${Prisma.join(cond, " AND ")}`
      : [];
    ids = rows.map((r) => r.id);
  }
  return db.product.findMany({
    where: {
      published: true,
      company: { blocked: false },
      ...(ids ? { id: { in: ids } } : {}),
      ...(opts.categorySlug ? { category: inCategory(opts.categorySlug) } : {}),
      ...(opts.origin ? { originCountry: opts.origin } : {}),
      ...(opts.incoterm ? { incoterms: { has: opts.incoterm as Incoterm } } : {}),
      ...(opts.companyId ? { companyId: opts.companyId } : {}),
      ...(opts.hs ? { hsCode: { startsWith: opts.hs } } : {}),
      ...(opts.promo ? { promoPercent: { gt: 0 }, OR: [{ promoUntil: null }, { promoUntil: { gt: new Date() } }] } : {}),
      ...(opts.newDays ? { createdAt: { gt: new Date(Date.now() - opts.newDays * 86400_000) } } : {}),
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

/** The brand behind a readable URL slug (/brands/anatolia-steel), with its product count; null when there is none. */
export async function getBrandBySlug(slug: string) {
  const brands = await getBrands();
  return brands.find((b) => slugBase(b.name) === slug) ?? null;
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

const tileInclude = { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" as const } } };

/** Same goods first, then the same group, then the whole section, most recent first. */
export async function getSimilar(p: { id: string; categoryId: string }, take = 8) {
  await connection();
  const tree = await goodsTree();
  const out: Prisma.ProductGetPayload<{ include: typeof tileInclude }>[] = [];
  for (const c of tree.path(tree.byId.get(p.categoryId)?.slug).reverse()) {
    if (out.length >= take) break;
    out.push(...await db.product.findMany({
      where: { published: true, company: { blocked: false }, category: inCategory(c.slug), id: { notIn: [p.id, ...out.map((x) => x.id)] } },
      include: tileInclude,
      orderBy: { createdAt: "desc" },
      take: take - out.length,
    }));
  }
  return out;
}

/** "Bought together": other products from the orders that contained this one. */
export async function getBoughtTogether(productId: string, take = 8) {
  await connection();
  const deals = await db.dealItem.findMany({ where: { productId }, select: { dealId: true } });
  if (!deals.length) return [];
  const rows = await db.dealItem.groupBy({
    by: ["productId"],
    where: { dealId: { in: deals.map((d) => d.dealId) }, productId: { not: productId } },
    _count: { productId: true },
    orderBy: { _count: { productId: "desc" } },
    take,
  });
  const ids = rows.map((r) => r.productId).filter((x): x is string => !!x);
  const products = await db.product.findMany({ where: { id: { in: ids }, published: true }, include: tileInclude });
  return ids.map((id) => products.find((p) => p.id === id)).filter((p) => !!p);
}

/** True when this product has the lowest best-tier price among same-category products in the same unit and currency. */
export async function isBestPrice(p: { id: string; categoryId: string; unit: string; currency: string }) {
  await connection();
  const peers = await db.product.findMany({
    where: { published: true, categoryId: p.categoryId, unit: p.unit, currency: p.currency },
    select: { id: true, priceTiers: { select: { price: true } } },
  });
  if (peers.length < 2) return false;
  const best = (x: (typeof peers)[number]) => Math.min(...x.priceTiers.map((t) => Number(t.price)));
  const mine = peers.find((x) => x.id === p.id);
  return !!mine && peers.every((x) => x.id === p.id || best(mine) <= best(x));
}

export async function getProductReviews(productId: string) {
  await connection();
  return db.productReview.findMany({ where: { productId, hidden: false }, include: { company: true }, orderBy: { createdAt: "desc" } });
}

/** Words of a product name used to tell analogues apart within one HS heading (e.g. diesel vs fuel oil, both 2710). */
function nameWords(name: unknown) {
  const en = typeof name === "object" && name ? String((name as Record<string, string>).en ?? "") : String(name ?? "");
  return new Set(en.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2).slice(0, 3));
}

/** HS headings up to two away within the same chapter: "4412" → 4410, 4411, 4413, 4414. */
function nearHeadings(hs: string) {
  const n = Number(hs.slice(0, 4));
  return [-1, 1, -2, 2].map((d) => String(n + d).padStart(4, "0")).filter((h) => h.slice(0, 2) === hs.slice(0, 2));
}

/**
 * Analogues: the same goods (same HS code, closest name) from other producers, other countries first,
 * so a buyer can compare origins and prices. When there are few, goods of the neighbouring headings of the same HS chapter
 * (plywood 4412 → fibreboard 4411, particle board 4410), never the rest of the category (cement next to plywood).
 * The category stands in only for a product without an HS code.
 */
export async function getAnalogs(p: { id: string; companyId: string; categoryId: string; hsCode: string | null; originCountry: string; name: unknown }, take = 12) {
  await connection();
  const base = { published: true, company: { blocked: false }, id: { not: p.id }, companyId: { not: p.companyId } };
  const list = p.hsCode
    ? await db.product.findMany({ where: { ...base, hsCode: { startsWith: p.hsCode.slice(0, 4) } }, include: tileInclude, take: 200 })
    : [];
  const words = nameWords(p.name);
  const score = (q: (typeof list)[number]) => {
    const w = nameWords(q.name);
    let s = [...words].filter((x) => w.has(x)).length * 10;
    if (q.originCountry !== p.originCountry) s += 3;
    return s;
  };
  // One product per producer, best match first, then spread across countries.
  const seen = new Set<string>();
  const picked = [...list].sort((a, b) => score(b) - score(a)).filter((q) => (seen.has(q.companyId) ? false : (seen.add(q.companyId), true)));
  const relevant = picked.filter((q) => score(q) >= 10 || !words.size);
  const out = (relevant.length >= 3 ? relevant : picked).slice(0, take);
  if (out.length >= 4) return out;
  const near = p.hsCode ? nearHeadings(p.hsCode) : null;
  const more = await db.product.findMany({ where: { ...base, ...(near ? { OR: near.map((h) => ({ hsCode: { startsWith: h } })) } : { categoryId: p.categoryId }), id: { notIn: [p.id, ...out.map((q) => q.id)] } }, include: tileInclude, orderBy: { createdAt: "desc" }, take: take - out.length });
  return [...out, ...more];
}

/** The platform's own picture of an HS heading: producers and capacity in the country and worldwide. */
export async function getHsPlatformStats(hsCode: string | null, country: string) {
  await connection();
  if (!hsCode) return null;
  const rows = await db.product.findMany({
    where: { published: true, hsCode, company: { blocked: false } },
    select: { companyId: true, originCountry: true, capacityMonth: true, unit: true },
  });
  const inCountry = rows.filter((r) => r.originCountry === country);
  const sum = (xs: typeof rows) => xs.reduce((s, r) => s + Number(r.capacityMonth ?? 0), 0);
  return {
    producers: new Set(inCountry.map((r) => r.companyId)).size,
    producersWorld: new Set(rows.map((r) => r.companyId)).size,
    countries: new Set(rows.map((r) => r.originCountry)).size,
    capacity: sum(inCountry),
    capacityWorld: sum(rows),
    sameUnit: new Set(rows.map((r) => r.unit)).size === 1,
  };
}
