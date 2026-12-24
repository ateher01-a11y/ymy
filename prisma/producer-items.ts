/**
 * Runs on every deployment (scripts/deploy-db.ts), after the producer directory: loads goods read from the companies'
 * own sites (prisma/data/producer-items.jsonl.gz, built by scripts/producer-items, see the README there). Only when
 * the file changed (its SHA-256 is kept in PlatformSetting "producerItemsData"). Goods missing from the new file go;
 * those an operator hid stay hidden.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { PrismaClient } from "@prisma/client";
import { normalize } from "../src/lib/search-terms";
import { slugBase } from "../src/lib/slug";

const FILE = join(__dirname, "data", "producer-items.jsonl.gz");
const KEY = "producerItemsData";
const BATCH = 1000;

export type ItemRow = {
  producer: string; cat: string; name: string; lang?: string | null; brand?: string | null; sku?: string | null; attrs?: { key: string; value: string }[];
  price?: number | null; currency?: string | null; unit?: string | null; url: string; at: string; rank: number;
};

export const itemKey = (url: string) => createHash("sha256").update(url).digest("hex").slice(0, 16);
/** What the catalog search looks through; the same normalize() is applied to the query. */
export const searchText = (r: Pick<ItemRow, "name" | "brand" | "sku" | "attrs">) =>
  normalize([r.name, r.brand, r.sku, ...(r.attrs ?? []).map((a) => `${a.key} ${a.value}`)].filter(Boolean).join(" ")).slice(0, 3000);

export async function loadProducerItems(db: PrismaClient, rows: ItemRow[]): Promise<{ items: number; companies: number; removed: number }> {
  const [producers, categories] = await Promise.all([
    db.producer.findMany({ select: { id: true, slug: true } }).then((l) => new Map(l.map((p) => [p.slug, p.id]))),
    db.category.findMany({ select: { id: true, slug: true } }).then((l) => new Map(l.map((c) => [c.slug, c.id]))),
  ]);
  const data = new Map<string, object>();
  const companies = new Set<string>();
  for (const r of rows) {
    const producerId = producers.get(r.producer);
    const categoryId = categories.get(r.cat);
    if (!producerId || !categoryId) continue;
    const key = itemKey(r.url);
    companies.add(producerId);
    data.set(key, {
      id: `pi_${key}`, key, slug: `${slugBase(r.name) || "item"}-${key.slice(0, 8)}`, producerId, categoryId, name: r.name, lang: r.lang ?? null, brand: r.brand ?? null, sku: r.sku ?? null,
      attributes: r.attrs ?? [], price: r.price ?? null, currency: r.currency ?? null, unit: r.unit ?? null, sourceUrl: r.url, seenAt: r.at, search: searchText(r), rank: r.rank,
    });
  }
  const list = [...data.values()];
  for (let i = 0; i < list.length; i += BATCH) {
    await db.$executeRaw`
      INSERT INTO "ProducerItem" (id, key, slug, "producerId", "categoryId", name, lang, brand, sku, attributes, price, currency, unit, "sourceUrl", "seenAt", search, rank)
      SELECT id, key, slug, "producerId", "categoryId", name, lang, brand, sku, attributes, price, currency, unit, "sourceUrl", "seenAt", search, rank
      FROM jsonb_to_recordset(${JSON.stringify(list.slice(i, i + BATCH))}::jsonb) AS r(id text, key text, slug text, "producerId" text, "categoryId" text, name text, lang text, brand text, sku text,
        attributes jsonb, price numeric, currency text, unit text, "sourceUrl" text, "seenAt" date, search text, rank int)
      ON CONFLICT (key) DO UPDATE SET slug = excluded.slug, "producerId" = excluded."producerId", "categoryId" = excluded."categoryId", name = excluded.name, lang = excluded.lang, brand = excluded.brand,
        sku = excluded.sku, attributes = excluded.attributes, price = excluded.price, currency = excluded.currency, unit = excluded.unit, "sourceUrl" = excluded."sourceUrl", "seenAt" = excluded."seenAt",
        search = excluded.search, rank = excluded.rank`;
  }
  const removed = await db.$executeRaw`DELETE FROM "ProducerItem" WHERE NOT hidden AND key <> ALL(${[...data.keys()]}::text[])`;
  return { items: list.length, companies: companies.size, removed };
}

export async function applyProducerItems(db: PrismaClient) {
  // Previews of other branches share the demo database: the goods go in only with the branch the demo site runs.
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF !== "demo") return null;
  if (!existsSync(FILE)) return null;
  const buf = readFileSync(FILE);
  // The goods tree gives the categories, so its change loads the goods again.
  const tree = await db.platformSetting.findUnique({ where: { key: "goodsTree" } });
  const hash = createHash("sha256").update(buf).update(tree?.value ?? "").digest("hex");
  const seen = await db.platformSetting.findUnique({ where: { key: KEY } });
  if (seen?.value === hash) return null;
  const r = await loadProducerItems(db, gunzipSync(buf).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  await db.platformSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: hash }, update: { value: hash } });
  return r;
}
