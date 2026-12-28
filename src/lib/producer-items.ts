import "server-only";
/**
 * Goods of companies from the producer directory (model ProducerItem), read from the companies' own sites.
 * They are shown beside the sellers' offers and never mixed with them: no cart, no deal, the price is approximate,
 * and the buyer asks for photos and a quotation. Goods of a company that claimed its page or asked for removal are out.
 */
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { Prisma } from "@prisma/client";
import { db, plain } from "@/lib/db";
import { convertKnown, type Rates } from "@/lib/money";
import { CATALOG_TAG, goodsTree } from "@/lib/goods";
import { planSql, searchPlan, type SearchColumns, type SearchPlan } from "@/lib/search";
import { hasLocale, type Locale } from "@/lib/i18n";
import { productSlug } from "@/lib/slug";
import { site } from "@/config/site";

export const ITEMS_PER_PAGE = 24;

export type ItemTile = {
  id: string; slug: string; name: string; lang: string | null; categoryId: string; price: number | null; currency: string | null; unit: string | null;
  producer: string; producerSlug: string; country: string; attributes: { key: string; value: string }[];
};
export type ItemFilter = {
  lang: Locale; category?: string; q?: string; origin?: string; producerId?: string; exceptId?: string;
  /** In `currency`; goods without a published price are left out when a limit is given. */
  priceMin?: number; priceMax?: number; currency?: string; rates?: Rates;
  priced?: boolean;
  sort?: "cheap" | "expensive"; page?: number; take?: number;
};

/** Goods open to visitors, for raw SQL with the aliases i (item) and p (producer). */
const VISIBLE = Prisma.sql`NOT i.hidden AND NOT p.hidden AND p."companyId" IS NULL`;

/** How the goods answer the request: every word fits; they fit, but not the other filters; only close goods; or nothing close, so just goods of the catalog. */
export type ItemMatch = "exact" | "wider" | "similar" | "any";
type Found = { total: number; items: ItemTile[]; match: ItemMatch };

const COLUMNS: SearchColumns = { words: Prisma.sql`i.words`, text: Prisma.sql`i.search`, name: Prisma.sql`lower(i.name)`, category: Prisma.sql`i."categoryId"`, company: Prisma.sql`lower(p.name)` };

async function read(f: ItemFilter, plan: SearchPlan | null = null): Promise<Found> {
  const where = [VISIBLE];
  if (f.category) {
    const tree = await goodsTree();
    const root = tree.bySlug.get(f.category);
    if (!root) return { total: 0, items: [], match: "exact" };
    const ids = [root, ...(tree.children.get(root.id) ?? []).flatMap((g) => [g, ...(tree.children.get(g.id) ?? [])])].map((c) => c.id);
    where.push(Prisma.sql`i."categoryId" = ANY(${ids})`);
  }
  if (f.origin) where.push(Prisma.sql`p.country = ${f.origin}`);
  if (f.producerId) where.push(Prisma.sql`i."producerId" = ${f.producerId}`);
  if (f.priced) where.push(Prisma.sql`i.price IS NOT NULL`);
  if (f.exceptId) where.push(Prisma.sql`i.id <> ${f.exceptId}`);
  // Prices of all currencies compare in US dollars; a currency without a known rate can't be compared.
  const usd = Prisma.sql`(i.price::float8 / (${JSON.stringify({ ...f.rates, USD: 1 })}::jsonb ->> i.currency)::float8)`;
  const limit = (v: number) => convertKnown(v, f.currency ?? "USD", "USD", { ...f.rates, USD: 1 });
  const min = f.priceMin != null ? limit(f.priceMin) : null;
  const max = f.priceMax != null ? limit(f.priceMax) : null;
  if (min != null) where.push(Prisma.sql`${usd} >= ${min}::float8`);
  if (max != null) where.push(Prisma.sql`${usd} <= ${max}::float8`);
  if (!plan) return { ...(await list(f, where, usd)), match: "exact" };

  const sql = planSql(plan, COLUMNS);
  const exact = await list(f, [...where, sql.fits], usd, sql.score, plan.broad ? sql.named : undefined);
  if (exact.total) return { ...exact, match: "exact" };
  if (f.category || f.origin || min != null || max != null) {
    const wider = await read({ ...f, category: undefined, origin: undefined, priceMin: undefined, priceMax: undefined }, plan);
    return wider.match === "exact" ? { ...wider, match: "wider" } : wider;
  }
  if (plan.words.length > 1) {
    const some = await list(f, [...where, sql.some], usd, sql.someScore);
    if (some.total) return { ...some, match: "similar" };
  }
  // The named goods have no offers yet: their neighbours in the catalog.
  for (const ids of plan.near) {
    if (!ids.length) continue;
    const next = await list(f, [...where, Prisma.sql`i."categoryId" = ANY(${ids})`], usd);
    if (next.total) return { ...next, match: "similar" };
  }
  if (plan.numbers.length) {
    const some = await list(f, [...where, Prisma.sql`i.search LIKE ANY(${plan.numbers.map((n) => `%${n}%`)})`], usd);
    if (some.total) return { ...some, match: "similar" };
  }
  return { ...(await list(f, where, usd)), match: "any" };
}

/** One page of goods. `score`: closeness to the request; `kinds`: goods of the named part of the catalog go first, one kind after another. */
async function list(f: ItemFilter, where: Prisma.Sql[], usd: Prisma.Sql, score?: Prisma.Sql, kinds?: Prisma.Sql): Promise<{ total: number; items: ItemTile[] }> {
  const take = f.take ?? ITEMS_PER_PAGE;
  // Names in the visitor's language first, then English; one item of each company in turn.
  const byName = Prisma.sql`(CASE WHEN i.lang = ${f.lang} THEN 0 WHEN i.lang = 'en' THEN 1 ELSE 2 END), i.rank, i.key`;
  // Goods with a published price go before "price on request".
  const priced = Prisma.sql`(i.price IS NULL), ${byName}`;
  const close = score ? Prisma.sql`${score} DESC, ${priced}` : priced;
  const order = f.sort === "cheap" ? Prisma.sql`${usd} ASC NULLS LAST, ${byName}` : f.sort === "expensive" ? Prisma.sql`${usd} DESC NULLS LAST, ${byName}`
    : kinds ? Prisma.sql`${kinds} DESC, row_number() OVER (PARTITION BY i."categoryId" ORDER BY ${close}), ${close}` : close;
  const from = Prisma.sql`FROM "ProducerItem" i JOIN "Producer" p ON p.id = i."producerId" WHERE ${Prisma.join(where, " AND ")}`;
  const [count, items] = await Promise.all([
    db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n ${from}`,
    db.$queryRaw<ItemTile[]>`SELECT i.id, i.slug, i.name, i.lang, i."categoryId", i.price::float8 AS price, i.currency, i.unit, p.name AS producer, p.slug AS "producerSlug", p.country, i.attributes ${from}
      ORDER BY ${order} LIMIT ${take} OFFSET ${((f.page ?? 1) - 1) * take}`,
  ]);
  return { total: count[0].n, items: items.map((i) => ({ ...i, attributes: i.attributes.slice(0, 3) })) };
}

/** Goods for the filters. A request never ends with nothing: without exact goods the closest ones come, marked by `match`. */
export async function findItems(f: ItemFilter): Promise<Found> {
  await connection();
  return read(f, f.q ? await searchPlan(f.q) : null);
}

/** First page without filters, for prerendered views; refreshed hourly. */
export async function itemsFirstPage(lang: Locale, category?: string, take = ITEMS_PER_PAGE, priced = false) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const { total, items } = await read({ lang, category, take, priced });
  return plain({ total, items });
}

/** Goods per category slug, those of the levels below included. */
export async function itemCounts(): Promise<Map<string, number>> {
  return new Map(await countRows());
}
async function countRows(): Promise<[string, number][]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const [tree, rows] = await Promise.all([
    goodsTree(),
    db.producerItem.groupBy({ by: ["categoryId"], where: { hidden: false, producer: { hidden: false, companyId: null } }, _count: true }),
  ]);
  const out = new Map<string, number>();
  for (const r of rows) for (const c of tree.path(tree.byId.get(r.categoryId)?.slug)) out.set(c.slug, (out.get(c.slug) ?? 0) + r._count);
  return [...out];
}

/** Countries of the companies whose goods are listed, for the catalog's filter. */
export async function itemCountries(): Promise<string[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return (await db.producer.findMany({ where: { hidden: false, companyId: null, items: { some: { hidden: false } } }, select: { country: true }, distinct: ["country"] })).map((r) => r.country);
}

export const itemPage = (slug: string) => db.producerItem.findFirst({ where: { slug, hidden: false }, include: { producer: true, category: true } });

/**
 * The goods collected from the company's site become its drafts: it checks prices and terms and publishes them itself.
 * Until then nobody sees them, because the directory's cards of a claimed company are off.
 */
export async function itemsToDrafts(tx: Prisma.TransactionClient, producerId: string, companyId: string, country: string) {
  const items = await tx.producerItem.findMany({ where: { producerId, hidden: false }, include: { category: { select: { unit: true, hsCodes: true } } }, orderBy: { rank: "asc" } });
  const skus = new Set<string>();
  for (const i of items) {
    const sku = i.sku && !skus.has(i.sku) ? i.sku : null;
    if (sku) skus.add(sku);
    const known = i.currency && (site.currencies as readonly string[]).includes(i.currency);
    await tx.product.create({
      data: {
        companyId, categoryId: i.categoryId, slug: productSlug(i.name, i.key.slice(0, 8)), name: { [hasLocale(i.lang ?? "") ? i.lang! : "en"]: i.name }, brand: i.brand, sku, originCountry: country,
        unit: i.unit ?? i.category.unit ?? "pcs", currency: known ? i.currency! : "USD", moq: 1, incoterms: ["EXW"], attributes: i.attributes ?? [], hsCode: i.category.hsCodes[0] ?? null, published: false,
        ...(known && i.price ? { priceTiers: { create: [{ minQty: 1, price: i.price, incoterm: "EXW" as const }] } } : {}),
      },
    });
  }
}
