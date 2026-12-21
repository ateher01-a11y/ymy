import "server-only";
/**
 * Old product URLs → current ones (301), for proxy.ts. Products keep their earlier slugs in oldSlugs (see prisma/readable-slugs.ts).
 * The whole map is small (one row per renamed product) and is read once per server instance every 10 minutes,
 * so product pages don't pay a database query each.
 */
import { db } from "@/lib/db";

const TTL = 10 * 60_000;
let cache: { at: number; map: Map<string, string> } | null = null;
let loading: Promise<Map<string, string>> | null = null;

async function load() {
  const rows = await db.product.findMany({ where: { NOT: { oldSlugs: { isEmpty: true } } }, select: { slug: true, oldSlugs: true } });
  const map = new Map<string, string>();
  for (const r of rows) for (const s of r.oldSlugs) map.set(s, r.slug);
  cache = { at: Date.now(), map };
  return map;
}

/** The current slug for an old one, or null when the slug is current or unknown. */
export async function currentProductSlug(slug: string): Promise<string | null> {
  if (!cache || Date.now() - cache.at > TTL) {
    loading ??= load().finally(() => (loading = null));
    // A stale map still answers while a fresh one loads; the very first request waits for it.
    if (!cache) await loading.catch(() => null);
  }
  const to = cache?.map.get(slug);
  return to && to !== slug ? to : null;
}

/** Readable slug of a company or tender opened by its id (old links), or null. One primary-key lookup. */
export async function slugForId(kind: "companies" | "rfq", id: string): Promise<string | null> {
  const row = kind === "companies"
    ? await db.company.findUnique({ where: { id }, select: { slug: true } })
    : await db.rfq.findUnique({ where: { id }, select: { slug: true } });
  return row?.slug ?? null;
}
