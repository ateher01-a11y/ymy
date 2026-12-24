/**
 * Runs on every deployment (scripts/deploy-db.ts): loads the producer directory from prisma/data/producers.jsonl.gz
 * (built from Wikidata, the TİM 2025 exporters ranking and the companies' own sites; see that file's README).
 * Only when the file changed (its SHA-256 is kept in PlatformSetting "producersData"). New companies are added;
 * known ones get fresh public data, while the operator's funnel (stage, notes, visits), removals and claims stay.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { Prisma, PrismaClient } from "@prisma/client";

const FILE = join(__dirname, "data", "producers.jsonl.gz");
const KEY = "producersData";

type Row = {
  slug: string; name: string; nativeName?: string | null; country: string; city?: string | null; website?: string | null; domain?: string | null;
  industries: string[]; products?: Record<string, string[]> | null; about?: Record<string, string> | null; siteText?: string | null;
  founded?: number | null; heavy?: boolean; source: string; emails?: string[]; letterKey: string;
};

const fields = (r: Row) => ({
  name: r.name, nativeName: r.nativeName ?? null, country: r.country, city: r.city ?? null, website: r.website ?? null, domain: r.domain ?? null,
  industries: r.industries, products: (r.products ?? undefined) as Prisma.InputJsonValue | undefined, about: (r.about ?? undefined) as Prisma.InputJsonValue | undefined,
  siteText: r.siteText ?? null, founded: r.founded ?? null, heavy: Boolean(r.heavy), source: r.source, emails: r.emails ?? [],
});

export async function applyProducers(db: PrismaClient): Promise<{ added: number; updated: number } | null> {
  if (!existsSync(FILE)) return null;
  const buf = readFileSync(FILE);
  const hash = createHash("sha256").update(buf).digest("hex");
  const seen = await db.platformSetting.findUnique({ where: { key: KEY } });
  if (seen?.value === hash) return null;

  const rows: Row[] = gunzipSync(buf).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const known = new Map((await db.producer.findMany({ select: { slug: true, id: true } })).map((p) => [p.slug, p.id]));
  const fresh = rows.filter((r) => !known.has(r.slug));
  for (let i = 0; i < fresh.length; i += 1000) {
    await db.producer.createMany({ data: fresh.slice(i, i + 1000).map((r) => ({ slug: r.slug, letterKey: r.letterKey, ...fields(r) })), skipDuplicates: true });
  }
  const old = rows.filter((r) => known.has(r.slug));
  for (let i = 0; i < old.length; i += 500) {
    await db.$transaction(old.slice(i, i + 500).map((r) => db.producer.update({ where: { id: known.get(r.slug)! }, data: fields(r) })));
  }
  await db.platformSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: hash }, update: { value: hash } });
  return { added: fresh.length, updated: old.length };
}
