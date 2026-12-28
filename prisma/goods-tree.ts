/**
 * Runs on every deployment (scripts/deploy-db.ts): loads the tree of goods (sections → groups → goods) from
 * prisma/data/goods into Category, see the README there. Only when the files changed (their SHA-256 is kept in
 * PlatformSetting "goodsTree"). Then products filed under a whole section move to their goods by HS code and name.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PrismaClient } from "@prisma/client";
import { slugBase } from "../src/lib/slug";

const DIR = join(__dirname, "data", "goods");
const KEY = "goodsTree";
const LANGS = ["ru", "en", "zh", "de", "es", "it", "fr", "tr", "ar", "pt"] as const;

export type GoodsNode = {
  slug: string; parent: string | null; level: 0 | 1 | 2;
  /** The section's icon, also on its groups and goods (tiles without a photo show it). */
  icon: string | null;
  /** Null for a section that already exists on the site: its names stay as they are. */
  name: Record<string, string> | null;
  sort: number; hsCodes: string[]; unit: string | null; madeFrom: string[];
};

const names = (f: string[], where: string) => {
  if (f.length !== LANGS.length || f.some((x) => !x.trim())) throw new Error(`${where}: ${LANGS.length} names expected`);
  return Object.fromEntries(LANGS.map((l, i) => [l, f[i].trim()]));
};

/** Reads the files into a flat list, parents first. Throws on a malformed line or an unknown name in chains.txt. */
export function readGoodsTree(): { nodes: GoodsNode[]; hash: string } {
  const files = readdirSync(DIR).filter((f) => /^\d.*\.txt$/.test(f)).sort();
  const hash = createHash("sha256");
  const nodes: GoodsNode[] = [];
  const bySlug = new Map<string, GoodsNode>();
  const groups = new Map<string, GoodsNode>();
  const goods = new Map<string, GoodsNode>();
  const add = (n: GoodsNode) => { nodes.push(n); bySlug.set(n.slug, n); return n; };
  // The section slugs are fixed and must not be taken by a group or goods with the same transliteration.
  const texts = files.map((f) => [f, readFileSync(join(DIR, f), "utf8")] as const);
  const reserved = new Set(texts.flatMap(([, s]) => [...s.matchAll(/^# ([a-z]+)\|/gm)].map((m) => m[1])));
  const freeSlug = (ru: string) => {
    const base = slugBase(ru);
    let slug = base;
    for (let i = 2; bySlug.has(slug) || reserved.has(slug); i++) slug = `${base}-${i}`;
    return slug;
  };
  for (const [file, text] of texts) {
    hash.update(text);
    let section: GoodsNode | undefined;
    let group: GoodsNode | undefined;
    text.split("\n").forEach((line, i) => {
      if (!line.trim()) return;
      const where = `${file}:${i + 1}`;
      if (line.startsWith("## ")) {
        if (!section) throw new Error(`${where}: group outside a section`);
        const f = line.slice(3).split("|");
        const key = `${section.slug}|${f[0].trim()}`;
        group = groups.get(key);
        if (!group) {
          group = add({ slug: freeSlug(f[0]), parent: section.slug, level: 1, icon: section.icon, name: names(f, where), sort: groups.size, hsCodes: [], unit: null, madeFrom: [] });
          groups.set(key, group);
        }
      } else if (line.startsWith("# ")) {
        const [slug, icon, ...rest] = line.slice(2).split("|");
        section = bySlug.get(slug) ?? add({ slug, parent: null, level: 0, icon: icon?.trim() || null, name: rest.length ? names(rest, where) : null, sort: reserved.size && [...reserved].indexOf(slug), hsCodes: [], unit: null, madeFrom: [] });
        group = undefined;
      } else {
        if (!group) throw new Error(`${where}: goods outside a group`);
        const [hs, unit, ...rest] = line.split("|");
        const hsCodes = hs.split(",").map((c) => c.trim());
        if (hsCodes.some((c) => !/^\d{4}(\d\d)?$/.test(c))) throw new Error(`${where}: HS code expected`);
        const name = names(rest, where);
        if (goods.has(name.ru)) throw new Error(`${where}: "${name.ru}" is already in the tree`);
        goods.set(name.ru, add({ slug: freeSlug(name.ru), parent: group.slug, level: 2, icon: group.icon, name, sort: goods.size, hsCodes, unit: unit.trim() || "t", madeFrom: [] }));
      }
    });
  }
  const chains = readFileSync(join(DIR, "chains.txt"), "utf8");
  hash.update(chains);
  const find = (ru: string) => {
    const n = goods.get(ru.trim());
    if (!n) throw new Error(`chains.txt: "${ru}" is not in the tree`);
    return n;
  };
  for (const line of chains.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [product, from] = line.split(" < ");
    find(product).madeFrom = [...new Set(from.split(";").map((x) => find(x).slug))];
  }
  return { nodes, hash: hash.digest("hex") };
}

const stems = (s: string) => new Set(s.toLowerCase().replace(/ё/g, "е").split(/[^a-zа-я0-9]+/).filter((w) => w.length > 2).map((w) => w.slice(0, 5)));

type Leaf = { slug: string; parent: string | null; hsCodes: string[]; name: Record<string, string> | null };

/** The goods of a section that a product belongs to: by HS code, then by the words of its name; null when it is not clear. */
export function matchGoods(p: { hsCode: string | null; name: unknown }, leaves: Leaf[]): string | null {
  const hs = p.hsCode?.replace(/\D/g, "") ?? "";
  if (hs.length < 4) return null;
  const list = leaves.filter((l) => l.hsCodes.some((c) => c.startsWith(hs) || hs.startsWith(c)));
  if (list.length <= 1) return list[0]?.slug ?? null;
  const n = (p.name ?? {}) as Record<string, string>;
  // Words in common; among equals the goods whose own name is covered better ("Карбамид" before "КАС (карбамидо-…)").
  const score = (l: Leaf) => Math.max(...(["ru", "en"] as const).map((k) => {
    const mine = stems(n[k] ?? "");
    const own = [...stems(l.name?.[k] ?? "")];
    const hits = own.filter((w) => mine.has(w)).length;
    return hits ? hits + hits / own.length : 0;
  }));
  const ranked = list.map((l) => ({ l, s: score(l) })).sort((a, b) => b.s - a.s);
  if (ranked[0].s > 0 && ranked[0].s > ranked[1].s) return ranked[0].l.slug;
  // Several goods fit equally: their common group is still more exact than the whole section.
  const best = ranked.filter((r) => r.s === ranked[0].s);
  return best.every((r) => r.l.parent === best[0].l.parent) ? best[0].l.parent : null;
}

export async function applyGoodsTree(db: PrismaClient): Promise<{ categories: number; moved: number } | null> {
  // Previews of other branches share the demo database: the tree goes in only with the branch the demo site runs.
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF !== "demo") return null;
  const { nodes, hash } = readGoodsTree();
  const seen = await db.platformSetting.findUnique({ where: { key: KEY } });
  if (seen?.value === hash) return null;

  const known = new Map((await db.category.findMany()).map((c) => [c.slug, c]));
  const ids = new Map([...known].map(([slug, c]) => [slug, c.id]));
  for (const level of [0, 1, 2] as const) {
    const rows = nodes.filter((n) => n.level === level).map((n) => ({
      ...n, name: n.name ?? (known.get(n.slug)?.name as Record<string, string> | undefined),
    }));
    // A section without names in the files must exist already (it does after the seed).
    const data = rows.filter((n) => n.name).map((n) => ({
      slug: n.slug, name: n.name!, icon: n.icon ?? known.get(n.slug)?.icon ?? null, parentId: n.parent ? ids.get(n.parent)! : null,
      sort: n.sort, hsCodes: n.hsCodes, unit: n.unit, madeFrom: n.madeFrom,
    }));
    await db.category.createMany({ data: data.filter((d) => !known.has(d.slug)), skipDuplicates: true });
    const old = data.filter((d) => known.has(d.slug));
    for (let i = 0; i < old.length; i += 200) {
      await db.$transaction(old.slice(i, i + 200).map((d) => db.category.update({ where: { slug: d.slug }, data: d })));
    }
    for (const c of await db.category.findMany({ where: { slug: { in: data.map((d) => d.slug) } }, select: { id: true, slug: true } })) ids.set(c.slug, c.id);
  }

  const everything = nodes.filter((n) => n.level === 2);
  const parentOf = new Map(nodes.map((n) => [n.slug, n.parent]));
  let moved = 0;
  for (const s of nodes.filter((n) => n.level === 0)) {
    const leaves = everything.filter((n) => parentOf.get(n.parent!) === s.slug);
    const to = new Map<string, string[]>();
    for (const p of await db.product.findMany({ where: { categoryId: ids.get(s.slug) }, select: { id: true, name: true, hsCode: true } })) {
      // Goods that now have a section of their own (plywood under building materials → wood) are looked up in the whole tree.
      const slug = matchGoods(p, leaves) ?? matchGoods(p, everything);
      if (slug) to.set(slug, [...(to.get(slug) ?? []), p.id]);
    }
    for (const [slug, list] of to) {
      // Raw SQL keeps updatedAt: the goods themselves did not change.
      moved += await db.$executeRaw`UPDATE "Product" SET "categoryId" = ${ids.get(slug)!} WHERE id = ANY(${list})`;
    }
  }
  await db.platformSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: hash }, update: { value: hash } });
  return { categories: nodes.length, moved };
}
