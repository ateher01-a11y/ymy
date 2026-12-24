import "server-only";
/**
 * The tree of goods of the catalog: sections → groups → goods (loaded from prisma/data/goods on deploy).
 * Rows and product counts come from the data cache ("use cache", refreshed hourly and on a deploy), so catalog
 * and reference pages built on them are prerendered and their content is in the first HTML response.
 */
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { t, type Locale } from "@/lib/i18n";

export type GoodsCategory = { id: string; slug: string; name: unknown; icon: string | null; parentId: string | null; hsCodes: string[]; unit: string | null; madeFrom: string[] };

export type GoodsTree = {
  sections: GoodsCategory[];
  all: GoodsCategory[];
  byId: Map<string, GoodsCategory>;
  bySlug: Map<string, GoodsCategory>;
  children: Map<string, GoodsCategory[]>;
  /** Section, group and goods down to this slug, the slug's own category last. */
  path: (slug?: string) => GoodsCategory[];
  madeFrom: (c: GoodsCategory) => GoodsCategory[];
  usedFor: (c: GoodsCategory) => GoodsCategory[];
};

/** Products and tenders of a category and of everything below it (the tree is three levels deep). */
export const inCategory = (slug: string): Prisma.CategoryWhereInput => ({ OR: [{ slug }, { parent: { slug } }, { parent: { parent: { slug } } }] });

/** Cache tag of the catalog's cached reads (tree, counts, product lists of reference pages). */
export const CATALOG_TAG = "catalog";
/** Cache tag of the cached lists of lots and transport offers (/rfq, /logistics, /schedules); new ones drop it. */
export const MARKET_TAG = "market";

async function categoryRows(): Promise<GoodsCategory[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return db.category.findMany({
    orderBy: [{ sort: "asc" }, { slug: "asc" }],
    select: { id: true, slug: true, name: true, icon: true, parentId: true, hsCodes: true, unit: true, madeFrom: true },
  });
}

/** The tree is built once per list of rows the cache hands out (the same rows give the same tree). */
const trees = new WeakMap<GoodsCategory[], GoodsTree>();

function build(all: GoodsCategory[]): GoodsTree {
  const byId = new Map(all.map((c) => [c.id, c]));
  const bySlug = new Map(all.map((c) => [c.slug, c]));
  const children = new Map<string, GoodsCategory[]>();
  const uses = new Map<string, GoodsCategory[]>();
  const push = (m: Map<string, GoodsCategory[]>, k: string, c: GoodsCategory) => { const l = m.get(k); if (l) l.push(c); else m.set(k, [c]); };
  for (const c of all) {
    if (c.parentId) push(children, c.parentId, c);
    for (const m of c.madeFrom) push(uses, m, c);
  }
  return {
    all, byId, bySlug, children,
    sections: all.filter((c) => !c.parentId),
    path: (slug) => {
      const out: GoodsCategory[] = [];
      for (let c = slug ? bySlug.get(slug) : undefined; c; c = c.parentId ? byId.get(c.parentId) : undefined) out.unshift(c);
      return out;
    },
    madeFrom: (c) => c.madeFrom.flatMap((s) => bySlug.get(s) ?? []),
    usedFor: (c) => uses.get(c.slug) ?? [],
  };
}

export async function goodsTree(): Promise<GoodsTree> {
  const rows = await categoryRows();
  let tree = trees.get(rows);
  if (!tree) trees.set(rows, (tree = build(rows)));
  return tree;
}

/** One line of the header's catalog menu: a section or a group, its name in one language and its product count. */
export type MenuItem = { slug: string; name: string; icon: string | null; count: number; groups: { slug: string; name: string }[] };

/**
 * The header's catalog menu in one language. It is on every page, and every cache entry a prerendered page reads is
 * stored with that page: the full tree (all goods, ten languages) made each page's stored state ~0.7 MB and the build
 * ran out of memory. This read keeps the entry to the few kilobytes the menu shows.
 */
export async function catalogMenu(lang: string): Promise<MenuItem[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const [tree, counts] = await Promise.all([goodsTree(), productCounts()]);
  const name = (v: unknown) => t(v, lang as Locale);
  return tree.sections.map((c) => ({
    slug: c.slug, name: name(c.name), icon: c.icon, count: counts.get(c.slug) ?? 0,
    groups: (tree.children.get(c.id) ?? []).map((g) => ({ slug: g.slug, name: name(g.name) })),
  }));
}

export const categoryChildren = (tree: GoodsTree, slug: string) => tree.children.get(tree.bySlug.get(slug)?.id ?? "") ?? [];

/** Published products per category slug, those of the levels below included. */
export async function productCounts(): Promise<Map<string, number>> {
  return new Map(await countRows());
}

async function countRows(): Promise<[string, number][]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const [tree, rows] = await Promise.all([goodsTree(), db.product.groupBy({ by: ["categoryId"], where: { published: true, company: { blocked: false } }, _count: true })]);
  const out = new Map<string, number>();
  for (const r of rows) for (const c of tree.path(tree.byId.get(r.categoryId)?.slug)) out.set(c.slug, (out.get(c.slug) ?? 0) + r._count);
  return [...out];
}

const clean = (s: string) => s.toLowerCase().replace(/ё/g, "е");
// Word endings differ in search ("каучука", "шины"): long words match by their beginning.
const stem = (w: string) => (w.length > 5 ? w.slice(0, -2) : w.length > 4 ? w.slice(0, -1) : w);

/** Groups and goods whose name in any language, or HS code, fits every word of the query; closest names first. */
export function findGoods(tree: GoodsTree, q: string, take = 24): GoodsCategory[] {
  const words = clean(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 6);
  if (!words.length || words.join("").length < 2) return [];
  const digits = /^\d{4,10}$/.test(words.join(""));
  const code = words.join("").slice(0, 6);
  const scored = tree.all.flatMap((c) => {
    if (digits) return c.hsCodes.some((h) => h.startsWith(code) || code.startsWith(h)) ? [{ c, s: 1 }] : [];
    let best = 0;
    for (const n of Object.values((c.name ?? {}) as Record<string, string>)) {
      const name = clean(n);
      const parts = name.split(/[^\p{L}\p{N}]+/u);
      // From the start of a word; languages written without spaces match anywhere.
      if (!words.every((w) => (/^[\p{Script=Latin}\p{Script=Cyrillic}\p{N}]+$/u.test(w) ? parts.some((p) => p.startsWith(stem(w))) : name.includes(w)))) continue;
      best = Math.max(best, (name.startsWith(stem(words[0])) ? 2 : 1) + 1 / name.length);
    }
    return best ? [{ c, s: best }] : [];
  });
  return scored.sort((a, b) => b.s - a.s).slice(0, take).map((x) => x.c);
}
