import "server-only";
import { connection } from "next/server";
import type { PostKind } from "@prisma/client";
import { db } from "@/lib/db";

/** Published posts whose date has come (SEO articles are scheduled ahead, see scripts/blog-build.ts). */
const live = () => ({ published: true, OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] });

export async function getPosts(opts: { kind?: PostKind; topic?: string; take?: number; skip?: number; excludeId?: string } = {}) {
  await connection();
  return db.post.findMany({
    where: { ...live(), ...(opts.kind ? { kind: opts.kind } : {}), ...(opts.topic ? { topic: opts.topic } : {}), ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}) },
    orderBy: { publishedAt: "desc" },
    take: opts.take,
    skip: opts.skip,
  });
}

export async function countPosts(opts: { kind?: PostKind; topic?: string } = {}) {
  await connection();
  return db.post.count({ where: { ...live(), ...(opts.kind ? { kind: opts.kind } : {}), ...(opts.topic ? { topic: opts.topic } : {}) } });
}

/** Articles that are scheduled but not out yet: how many and when the last one goes out. */
export async function scheduledPosts() {
  await connection();
  const where = { published: true, publishedAt: { gt: new Date() } };
  const [count, last] = await Promise.all([db.post.count({ where }), db.post.findFirst({ where, orderBy: { publishedAt: "desc" }, select: { publishedAt: true } })]);
  return { count, last: last?.publishedAt ?? null };
}
export type PostRow = Awaited<ReturnType<typeof getPosts>>[number];

/** A live post; with preview (platform admins) also one that is scheduled for later. */
export async function getPost(slug: string, opts: { preview?: boolean } = {}) {
  await connection();
  return db.post.findFirst({ where: opts.preview ? { slug, published: true } : { slug, ...live() } });
}

export async function getFaqItems() {
  await connection();
  return db.faqItem.findMany({ where: { active: true }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
}

/** Body text split into paragraphs on blank lines. */
export function paragraphs(text: string) {
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/** URL-safe slug from a title (Latin letters and digits; Cyrillic is transliterated). */
export function slugify(s: string) {
  const map: Record<string, string> = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya" };
  return s.toLowerCase().split("").map((c) => map[c] ?? c).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "post";
}

/** Slugs of the blog posts that are out now (to drop links to articles that are still scheduled). */
export async function liveSlugs() {
  await connection();
  return (await db.post.findMany({ where: live(), select: { slug: true } })).map((p) => p.slug);
}
