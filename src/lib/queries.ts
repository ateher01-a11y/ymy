import { resolveCity } from "@/lib/agent/offers";
import "server-only";
import { slugBase } from "@/lib/slug";
import { connection } from "next/server";
import { Prisma, type Incoterm, type TransportMode } from "@prisma/client";
import { db, plain } from "@/lib/db";
import { openTrips } from "@/lib/trips";
import type { Rates } from "@/lib/money";
import { planSql, searchPlan, type SearchColumns } from "@/lib/search";
import { CATALOG_TAG, MARKET_TAG, goodsTree, inCategory, productCounts } from "@/lib/goods";
import { cacheLife, cacheTag } from "next/cache";
import { oneLang } from "@/lib/i18n";

// All reads here are fresh per request (marketplace data changes constantly).
// Callers render them inside <Suspense>.

export async function getRates(): Promise<Rates> {
  await connection();
  const rows = await db.currencyRate.findMany();
  return Object.fromEntries(rows.map((r) => [r.quote, Number(r.perUsd)]));
}

/** Rates fresh enough to decide on money: limits and approvals never rely on a rate the daily update has not touched for a week. */
export async function getMoneyRates(): Promise<Rates> {
  await connection();
  const rows = await db.currencyRate.findMany({ where: { OR: [{ quote: "USD" }, { updatedAt: { gt: new Date(Date.now() - 7 * 86_400_000) } }] } });
  return { USD: 1, ...Object.fromEntries(rows.map((r) => [r.quote, Number(r.perUsd)])) };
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
  return findProducts(opts);
}

const PRODUCT_COLUMNS: SearchColumns = { words: Prisma.sql`x.words`, text: Prisma.sql`o.text`, name: Prisma.sql`o.name`, category: Prisma.sql`o."categoryId"`, company: Prisma.sql`o.company` };

async function findProducts(opts: ProductFilter) {
  // Every word of the request in the name, characteristics, brand or SKU, or naming the goods' part of the catalog; closest first.
  let ids: string[] | undefined;
  const plan = opts.q ? await searchPlan(opts.q) : null;
  if (plan) {
    const sql = planSql(plan, PRODUCT_COLUMNS);
    ids = (await db.$queryRaw<{ id: string }[]>`SELECT id FROM (
        SELECT "Product".id, "Product"."categoryId", "Product"."createdAt", lower(co.name) AS company,
          translate(lower("Product".name::text), 'ё', 'е') AS name,
          translate(lower("Product".name::text || ' ' || coalesce("Product".attributes::text, '') || ' ' || coalesce("Product".brand, '') || ' ' || coalesce("Product".sku, '')), 'ё', 'е') AS text
        FROM "Product" JOIN "Company" co ON co.id = "Product"."companyId" WHERE published
      ) o CROSS JOIN LATERAL (SELECT setweight(to_tsvector('simple', o.name), 'A') || to_tsvector('simple', o.text) AS words) x
      WHERE ${sql.fits} ORDER BY ${sql.score} DESC, o."createdAt" DESC`).map((r) => r.id);
  }
  const products = await db.product.findMany({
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
    // Offers of real companies before the examples.
    orderBy: [{ company: { demo: "asc" } }, { createdAt: "desc" }],
    take: ids ? undefined : opts.take,
  });
  if (!ids) return products;
  const place = new Map(ids.map((id, i) => [id, i]));
  return products.sort((a, b) => place.get(a.id)! - place.get(b.id)!).slice(0, opts.take);
}

/*
 * Cached reads for the catalog's default view (first page, no filters), which is prerendered so that the
 * category's products are in the first HTML response; the visitor's own view (filters, delivery, favourites)
 * streams in over it. Refreshed hourly and when a product is saved.
 */
export async function catalogFirstPage(categorySlug: string | undefined, take: number) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const all = await findProducts({ categorySlug });
  // Promotions are judged at the time of the read, so the prerendered tiles don't read the clock.
  return plain({ at: new Date(), total: all.length, products: all.slice(0, take) });
}

/** Countries of origin and suppliers for the filter's lists. */
export async function catalogFilterLists() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const [origins, suppliers] = await Promise.all([
    db.product.findMany({ where: { published: true, company: { blocked: false } }, select: { originCountry: true }, distinct: ["originCountry"] }),
    db.company.findMany({ where: { type: { in: ["MANUFACTURER", "SUPPLIER", "PLATFORM"] }, blocked: false }, select: { id: true, name: true }, orderBy: [{ demo: "asc" }, { verified: "desc" }, { dealsDone: "desc" }, { name: "asc" }] }),
  ]);
  return { origins: origins.map((r) => r.originCountry), suppliers };
}

/*
 * Cached reads for the default (no-filter) views of the public sections (hits, new goods, promotions, suppliers,
 * brands, transport offers). They are prerendered, so the lists are in <main> of the first HTML response; the
 * visitor's own view (favourites, filters) streams in over them. Each entry is stored with every page that reads
 * it, so they hold one language and only what the lists show. Refreshed hourly and when a product is saved or
 * the demo switch flips (tag "catalog").
 */

type TileRow = Awaited<ReturnType<typeof findHits>>[number];
/**
 * A product tile's row in one language, without what a tile doesn't show: of the company only its link, name and
 * mark, of the category its name and icon. Only for ProductTile.
 */
function tileRow(p: TileRow, lang: string): TileRow {
  const { id, slug, name, verified, country, type, logoUrl, demo } = p.company;
  return plain({
    ...p, oldSlugs: [], name: oneLang(p.name, lang), description: null, attributes: null,
    company: { id, slug, name, verified, country, type, logoUrl, demo } as TileRow["company"],
    category: { id: p.category.id, slug: p.category.slug, icon: p.category.icon, name: oneLang(p.category.name, lang) } as TileRow["category"],
  });
}

/** Tiles of /hits, /novelties or /promos in one language; `at` is the time promotions were judged at. */
export async function sectionTiles(kind: "hits" | "new" | "promos", lang: string, take = 40) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const rows = kind === "hits" ? await findHits(take) : kind === "new" ? await findProducts({ take }) : await findPromos(take);
  return { at: new Date(), products: rows.map((p) => tileRow(p, lang)) };
}

/** The first suppliers of the list without a search, in one language (the prerendered list; visitors get all). */
export async function supplierList(lang: string, take = 100) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const rows = await findSuppliers({ take });
  return rows.map((c) => ({
    id: c.id, slug: c.slug, name: c.name, logoUrl: c.logoUrl, demo: c.demo, verified: c.verified, country: c.country, city: c.city, type: c.type,
    description: oneLang(c.description, lang), _count: c._count,
  }));
}

/** Figures and the first suppliers of the "become a supplier" page (/info/how): claims about the platform, so without the examples. */
export async function landingFigures() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const [companies, products, countries, lots, suppliers] = await Promise.all([
    db.company.count({ where: { blocked: false, demo: false } }),
    db.product.count({ where: { published: true, company: { demo: false } } }),
    db.company.findMany({ where: { blocked: false, demo: false }, distinct: ["country"], select: { country: true } }),
    db.rfq.count({ where: { status: "OPEN", closesAt: { gt: new Date() }, buyer: { demo: false } } }),
    findSuppliers({ take: 12, real: true }),
  ]);
  return {
    companies, products, countries: countries.length, lots,
    suppliers: suppliers.map((c) => ({ id: c.id, slug: c.slug, name: c.name, logoUrl: c.logoUrl, country: c.country, _count: c._count })),
  };
}

/** Departures of the coming weeks, soonest first (/schedules); `filter` narrows them by countries and mode. */
export function findDepartures(f: { from?: string; to?: string; mode?: TransportMode; weeks: number }, now = new Date()) {
  return db.logisticsOffer.findMany({
    where: { ...openTrips(now), departsAt: { gte: now, lte: new Date(now.getTime() + f.weeks * 7 * 86400_000) }, ...(f.from ? { originCountry: f.from } : {}), ...(f.to ? { destCountry: f.to } : {}), ...(f.mode ? { mode: f.mode } : {}), carrier: { blocked: false } },
    include: { carrier: { select: { id: true, name: true, verified: true, demo: true } } },
    orderBy: { departsAt: "asc" },
    take: 300,
  });
}

/** The schedule without filters (the next `weeks` weeks) with the countries for the filter's lists. */
export async function departuresDefault(weeks: number) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG, MARKET_TAG);
  const [countries, trips] = await Promise.all([findRouteCountries(), findDepartures({ weeks })]);
  return { countries, trips: plain(trips) };
}

/** Manufacturers of the directory that have not joined yet. */
export async function unclaimedProducers() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return db.producer.count({ where: { hidden: false, companyId: null } });
}

export async function brandList() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return findBrands();
}

/** Open transport offers without filters, with the countries for the filter's lists. */
export async function logisticsDefault() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG, MARKET_TAG);
  const [offers, countries] = await Promise.all([findLogisticsOffers({}), findRouteCountries()]);
  return { countries, offers: plain(offers.map(({ carrier, ...o }) => ({ ...o, carrier: { id: carrier.id, slug: carrier.slug, name: carrier.name, verified: carrier.verified, demo: carrier.demo } }))) };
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
    where: { ...openTrips(), originCountry: country, carrier: { blocked: false } },
    include: { carrier: true },
    orderBy: [{ hot: "desc" }, { price: "asc" }],
    take,
  });
}

export async function getOriginCountries() {
  await connection();
  const rows = await db.product.findMany({ where: { published: true, company: { blocked: false } }, select: { originCountry: true }, distinct: ["originCountry"] });
  return rows.map((r) => r.originCountry);
}

export async function getOpenRfqs(take?: number) {
  await connection();
  return db.rfq.findMany({
    where: { status: "OPEN", closesAt: { gt: new Date() }, buyer: { blocked: false } },
    include: { buyer: true, category: true, _count: { select: { bids: true } } },
    orderBy: [{ buyer: { demo: "asc" } }, { closesAt: "asc" }],
    take,
  });
}

export type LogisticsFilter = { hotOnly?: boolean; take?: number; mode?: string; from?: string; to?: string; q?: string };

export async function getLogisticsOffers(opts: LogisticsFilter = {}) {
  await connection();
  return findLogisticsOffers(opts);
}

function findLogisticsOffers(opts: LogisticsFilter) {
  // A city in any language and case form ("Стамбул", "istanbul") matches trips from or to it; other text is matched as written.
  const q = opts.q?.trim();
  const city = resolveCity(q);
  const names = city ? [city.ru, city.en] : q ? [q] : [];
  return db.logisticsOffer.findMany({
    where: {
      ...openTrips(),
      carrier: { blocked: false },
      ...(opts.hotOnly ? { hot: true } : {}),
      ...(opts.mode ? { mode: opts.mode as TransportMode } : {}),
      ...(opts.from ? { originCountry: opts.from } : {}),
      ...(opts.to ? { destCountry: opts.to } : {}),
      ...(names.length ? { OR: names.flatMap((n) => [{ origin: { contains: n, mode: "insensitive" as const } }, { destination: { contains: n, mode: "insensitive" as const } }]) } : {}),
    },
    include: { carrier: true },
    orderBy: [{ carrier: { demo: "asc" } }, { hot: "desc" }, { departsAt: "asc" }],
    take: opts.take,
  });
}

export async function getRouteCountries() {
  await connection();
  return findRouteCountries();
}

async function findRouteCountries() {
  const rows = await db.logisticsOffer.findMany({ where: openTrips(), select: { originCountry: true, destCountry: true } });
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
    db.logisticsOffer.count({ where: openTrips() }),
  ]);
  return { products, companies, routes };
}

/** Selling companies (manufacturers, suppliers, platforms) with their product counts. */
export async function getSuppliers(opts: { q?: string; take?: number } = {}) {
  await connection();
  return findSuppliers(opts);
}

function findSuppliers(opts: { q?: string; take?: number; real?: boolean }) {
  return db.company.findMany({
    where: {
      type: { in: ["MANUFACTURER", "SUPPLIER", "PLATFORM"] },
      blocked: false,
      ...(opts.real ? { demo: false } : {}),
      ...(opts.q?.trim() ? { name: { contains: opts.q.trim(), mode: "insensitive" as const } } : {}),
    },
    include: { _count: { select: { products: { where: { published: true } } } } },
    orderBy: [{ demo: "asc" }, { verified: "desc" }, { dealsDone: "desc" }, { name: "asc" }],
    take: opts.take,
  });
}

/** Brands: the product's own brand, or the manufacturer's name for its own goods. */
export async function getBrands() {
  await connection();
  return findBrands();
}

async function findBrands() {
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
  return findHits(take);
}

function findHits(take: number) {
  return db.product.findMany({
    where: { published: true, company: { blocked: false } },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } },
    orderBy: [{ company: { demo: "asc" } }, { dealItems: { _count: "desc" } }, { rfqs: { _count: "desc" } }, { company: { dealsDone: "desc" } }, { createdAt: "desc" }],
    take,
  });
}

export async function getCoverage() {
  await connection();
  return findCoverage();
}

/** The same from the data cache (hourly, tag "catalog"), for prerendered pages. */
export async function cachedCoverage() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return findCoverage();
}

async function findCoverage() {
  const [origins, routes, companies, examples] = await Promise.all([
    db.product.findMany({ where: { published: true }, select: { originCountry: true }, distinct: ["originCountry"] }),
    db.logisticsOffer.findMany({ where: openTrips(), select: { originCountry: true, destCountry: true } }),
    // Companies one can deal with now: sellers with goods and carriers with open trips, not every registration.
    db.company.count({ where: { blocked: false, OR: [{ products: { some: { published: true } } }, { logisticsOffers: { some: openTrips() } }] } }),
    db.company.count({ where: { blocked: false, demo: true }, take: 1 }),
  ]);
  // Countries of the goods only: a port of call on somebody's route is not a country of suppliers.
  const countries = new Set(origins.map((o) => o.originCountry));
  return { countries: [...countries].sort(), routes: routes.length, companies, demo: examples > 0 };
}

/** Products with a running promotion, biggest discount first. */
export async function getPromos(take?: number) {
  await connection();
  return findPromos(take);
}

function findPromos(take?: number) {
  return db.product.findMany({
    where: {
      published: true,
      company: { blocked: false },
      promoPercent: { gt: 0 },
      OR: [{ promoUntil: null }, { promoUntil: { gt: new Date() } }],
    },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } },
    orderBy: [{ company: { demo: "asc" } }, { promoPercent: "desc" }, { createdAt: "desc" }],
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
export async function isBestPrice(p: { id: string; categoryId: string; unit: string; currency: string; company: { demo: boolean } }) {
  await connection();
  const peers = await db.product.findMany({
    where: { published: true, categoryId: p.categoryId, unit: p.unit, currency: p.currency, company: { demo: p.company.demo } },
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
