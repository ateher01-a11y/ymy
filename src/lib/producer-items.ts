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
import { normalize, queryTerms } from "@/lib/search-terms";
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

/** Chinese has no spaces, so its words match anywhere; elsewhere the word's start, its ending aside ("станок" and "станки"). */
const sameWord = (word: string, asked: string) =>
  /[\u4e00-\u9fff]/.test(asked) ? word.includes(asked) : asked.length > 2 && (word.startsWith(asked) || (asked.length > 5 && Math.abs(word.length - asked.length) < 3 && word.startsWith(asked.slice(0, -2))));

/** Words of the names of the lowest categories in all languages. */
async function kindWords(): Promise<[string, string[]][]> {
  const tree = await goodsTree();
  return tree.all.filter((c) => c.parentId && !tree.children.get(c.id)?.length).map((c) => [c.id, normalize(Object.values((c.name ?? {}) as Record<string, string>).join(" ")).split(/[\s,()/:;«»-]+/).filter(Boolean)]);
}

async function read(f: ItemFilter): Promise<{ total: number; items: ItemTile[] }> {
  const take = f.take ?? ITEMS_PER_PAGE;
  const where = [VISIBLE];
  if (f.category) {
    const tree = await goodsTree();
    const root = tree.bySlug.get(f.category);
    if (!root) return { total: 0, items: [] };
    const ids = [root, ...(tree.children.get(root.id) ?? []).flatMap((g) => [g, ...(tree.children.get(g.id) ?? [])])].map((c) => c.id);
    where.push(Prisma.sql`i."categoryId" = ANY(${ids})`);
  }
  const terms = f.q?.trim() ? queryTerms(f.q) : [];
  const kinds = terms.length ? await kindWords() : [];
  for (const alts of terms) {
    // Names stay in the company's language, so a word also finds the goods whose kind is called so in any of the site's
    // languages: "насос" finds "Vertical pump".
    const ids = kinds.filter(([, words]) => alts.some((a) => words.some((w) => sameWord(w, a)))).map(([id]) => id);
    where.push(Prisma.sql`(${Prisma.join(alts.map((w) => { const like = `%${w.replace(/[\\%_]/g, "\\$&")}%`; return Prisma.sql`i.search LIKE ${like} OR lower(p.name) LIKE ${like}`; }), " OR ")} OR i."categoryId" = ANY(${ids}))`);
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
  // Names in the visitor's language first, then English; one item of each company in turn.
  const byName = Prisma.sql`(CASE WHEN i.lang = ${f.lang} THEN 0 WHEN i.lang = 'en' THEN 1 ELSE 2 END), i.rank, i.key`;
  const order = f.sort === "cheap" ? Prisma.sql`${usd} ASC NULLS LAST, ${byName}` : f.sort === "expensive" ? Prisma.sql`${usd} DESC NULLS LAST, ${byName}` : byName;
  const from = Prisma.sql`FROM "ProducerItem" i JOIN "Producer" p ON p.id = i."producerId" WHERE ${Prisma.join(where, " AND ")}`;
  const [count, items] = await Promise.all([
    db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n ${from}`,
    db.$queryRaw<ItemTile[]>`SELECT i.id, i.slug, i.name, i.lang, i."categoryId", i.price::float8 AS price, i.currency, i.unit, p.name AS producer, p.slug AS "producerSlug", p.country, i.attributes ${from}
      ORDER BY ${order} LIMIT ${take} OFFSET ${((f.page ?? 1) - 1) * take}`,
  ]);
  return { total: count[0].n, items: items.map((i) => ({ ...i, attributes: i.attributes.slice(0, 3) })) };
}

export async function findItems(f: ItemFilter) {
  await connection();
  return read(f);
}

/** First page without filters, for prerendered views; refreshed hourly. */
export async function itemsFirstPage(lang: Locale, category?: string, take = ITEMS_PER_PAGE, priced = false) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return plain(await read({ lang, category, take, priced }));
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
