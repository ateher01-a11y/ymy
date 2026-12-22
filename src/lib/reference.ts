import "server-only";
import { db, visibleProductSql } from "@/lib/db";
import { openTrips } from "@/lib/trips";
import { CITIES, type City } from "@/lib/geo";

/** Products on the platform by HS chapter (first two digits). */
export async function productsByChapter() {
  const rows = await db.$queryRaw<{ ch: string; n: bigint }[]>`
    SELECT substr("hsCode", 1, 2) AS ch, count(*) AS n FROM "Product" WHERE published AND "hsCode" IS NOT NULL AND ${await visibleProductSql()} GROUP BY 1`;
  return new Map(rows.map((r) => [r.ch, Number(r.n)]));
}

export const PORTS = CITIES.filter((c) => c.port);

/** Main city of a country for reference routes: its biggest port when it has one, else its first listed city. */
export function hubOf(country: string, wantPort = false): City | null {
  const list = CITIES.filter((c) => c.country === country);
  return (wantPort ? list.find((c) => c.port) : undefined) ?? list[0] ?? null;
}

/** Carriers' active trips whose ends or hubs name the place (English or Russian). */
export async function tripsThrough(names: string[], take = 20) {
  const or = names.flatMap((n) => [{ origin: { contains: n, mode: "insensitive" as const } }, { destination: { contains: n, mode: "insensitive" as const } }, { via: { has: n } }]);
  return db.logisticsOffer.findMany({ where: { ...openTrips(), OR: or, carrier: { blocked: false } }, include: { carrier: { select: { name: true } } }, orderBy: [{ departsAt: "asc" }], take });
}

/** Country pages: companies and products by country, and the largest export groups from trade statistics. */
export async function countryFacts(code: string) {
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
  return {
    companies, products,
    categories: cats.map((c) => ({ cat: catRows.find((x) => x.id === c.categoryId)!, n: c._count })).filter((c) => c.cat),
    exports: exports.map((e) => ({ ...e, usdM: Number(e.usdM), label: groups.find((g) => g.key === e.key)?.label ?? e.key })),
  };
}
