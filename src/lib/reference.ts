import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db, plain, visibleProductSql } from "@/lib/db";
import { openTrips } from "@/lib/trips";
import { CITIES, type City } from "@/lib/geo";
import { CATALOG_TAG, findGoods, goodsTree } from "@/lib/goods";
import { countryExport } from "@/lib/export-stats";
import { getDuty } from "@/lib/duties-server";

/*
 * Cached readers for the reference pages (HS codes, countries, ports, export). They read no cookies or request
 * data, so the pages are prerendered and their content is in <main> of the first HTML response, which is what
 * crawlers that don't run scripts index. Refreshed hourly; product edits and the demo switch drop them at once.
 */
const refCache = () => {
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
};


/** Products on the platform by HS chapter (first two digits). */
export async function productsByChapter() {
  return new Map(await chapterCounts());
}

async function chapterCounts(): Promise<[string, number][]> {
  "use cache";
  refCache();
  const rows = await db.$queryRaw<{ ch: string; n: bigint }[]>`
    SELECT substr("hsCode", 1, 2) AS ch, count(*) AS n FROM "Product" WHERE published AND "hsCode" IS NOT NULL AND ${await visibleProductSql()} GROUP BY 1`;
  return rows.map((r) => [r.ch, Number(r.n)]);
}

export const PORTS = CITIES.filter((c) => c.port);

/** Main city of a country for reference routes: its biggest port when it has one, else its first listed city. */
export function hubOf(country: string, wantPort = false): City | null {
  const list = CITIES.filter((c) => c.country === country);
  return (wantPort ? list.find((c) => c.port) : undefined) ?? list[0] ?? null;
}

/** Carriers' active trips whose ends or hubs name the place (English or Russian). */
export async function tripsThrough(names: string[], take = 20) {
  "use cache";
  refCache();
  const or = names.flatMap((n) => [{ origin: { contains: n, mode: "insensitive" as const } }, { destination: { contains: n, mode: "insensitive" as const } }, { via: { has: n } }]);
  return plain(await db.logisticsOffer.findMany({ where: { ...openTrips(), OR: or, carrier: { blocked: false } }, include: { carrier: { select: { name: true } } }, orderBy: [{ departsAt: "asc" }], take }));
}

/** Country pages: companies and products by country, and the largest export groups from trade statistics. */
export async function countryFacts(code: string) {
  "use cache";
  refCache();
  const [companies, products, cats, exports] = await Promise.all([
    db.company.count({ where: { country: code, blocked: false } }),
    db.product.count({ where: { originCountry: code, published: true } }),
    db.product.groupBy({ by: ["categoryId"], where: { originCountry: code, published: true }, _count: true, orderBy: { _count: { categoryId: "desc" } }, take: 8 }),
    db.tradeStat.findMany({ where: { country: code }, orderBy: { usdM: "desc" }, take: 10 }),
  ]);
  const [catRows, groups] = await Promise.all([
    db.category.findMany({ where: { id: { in: cats.map((c) => c.categoryId) } } }),
    db.tradeStatGroup.findMany({ where: { key: { in: exports.map((e) => e.key) } } }),
  ]);
  return plain({
    companies, products,
    categories: cats.map((c) => ({ cat: catRows.find((x) => x.id === c.categoryId)!, n: c._count })).filter((c) => c.cat),
    exports: exports.map((e) => ({ ...e, usdM: Number(e.usdM), label: groups.find((g) => g.key === e.key)?.label ?? e.key })),
  });
}

/** Carriers' trips on lanes that start or end in the country. */
export async function countryLanes(code: string) {
  "use cache";
  refCache();
  const rows = await db.logisticsOffer.groupBy({ by: ["originCountry", "destCountry"], where: { active: true, OR: [{ originCountry: code }, { destCountry: code }] }, _count: true });
  return rows.reduce((a, l) => a + l._count, 0);
}

/** Published products by country of origin (countries index). */
export async function productsByOrigin(): Promise<[string, number][]> {
  "use cache";
  refCache();
  const rows = await db.product.groupBy({ by: ["originCountry"], where: { published: true }, _count: true });
  return rows.map((x) => [x.originCountry, x._count]);
}

/** Customs territories whose tariff is loaded (export index). */
export async function tariffTerritories(): Promise<string[]> {
  "use cache";
  refCache();
  return (await db.tariffImport.findMany({ where: { status: "OK" }, select: { territory: true } })).map((x) => x.territory);
}

/** HS headings (4 digits) that have published products: the HS pages listed in the sitemap. */
export async function hsHeadings(): Promise<string[]> {
  "use cache";
  refCache();
  const rows = await db.$queryRaw<{ code: string }[]>`SELECT DISTINCT substr("hsCode", 1, 4) AS code FROM "Product" WHERE published AND ${await visibleProductSql()} AND length("hsCode") >= 4`;
  return rows.map((r) => r.code).sort();
}

const IMPORTERS = ["RU", "KZ", "UZ", "CN", "TR", "IN", "AE", "DE", "US"];

/** Everything the page of an HS code shows: latest products, sub-codes, origins, goods, world export, duties. */
export async function hsCodeData(c: string) {
  "use cache";
  refCache();
  const visible = await visibleProductSql();
  const [products, sub, origins] = await Promise.all([
    db.product.findMany({ where: { published: true, hsCode: { startsWith: c }, company: { blocked: false } }, include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } }, take: 12, orderBy: { updatedAt: "desc" } }),
    c.length < 6 ? db.$queryRaw<{ code: string; n: bigint }[]>`SELECT substr("hsCode", 1, ${c.length + 2}::int) AS code, count(*) AS n FROM "Product" WHERE published AND ${visible} AND "hsCode" LIKE ${c + "%"} AND length("hsCode") >= ${c.length + 2}::int GROUP BY 1 ORDER BY 1` : Promise.resolve([]),
    db.product.groupBy({ by: ["originCountry"], where: { published: true, hsCode: { startsWith: c } }, _count: true, orderBy: { _count: { originCountry: "desc" } }, take: 10 }),
  ]);
  const tree = await goodsTree();
  const goods = c.length >= 4 ? findGoods(tree, c, 40) : [];
  const hs4 = c.length >= 4 ? c : products[0]?.hsCode?.slice(0, 4) ?? null;
  const [stats, duties] = await Promise.all([
    hs4 ? countryExport(hs4, "RU") : null,
    c.length >= 4 ? Promise.all(IMPORTERS.map(async (imp) => ({ imp, d: await getDuty(imp, imp === "CN" ? "DE" : "CN", c) }))) : Promise.resolve([]),
  ]);
  return plain({
    // Promotions are judged at the time of the read, so the cached tiles don't read the clock.
    at: new Date(),
    products,
    sub: sub.map((s) => ({ code: s.code, n: Number(s.n) })),
    origins: origins.map((o) => ({ originCountry: o.originCountry, n: o._count })),
    goods, stats, duties,
  });
}
