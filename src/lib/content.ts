import "server-only";
import { connection } from "next/server";
import { cacheLife, cacheTag } from "next/cache";
import type { PostKind } from "@prisma/client";
import { db } from "@/lib/db";
import { oneLang, t, type Locale } from "@/lib/i18n";

/** A post is out in a language when it has no language list or the list names it. */
export const postInLang = (p: { langs?: string[] }, lang: string) => !p.langs?.length || p.langs.includes(lang);
export type PostSeo = { metaTitle?: string; sources?: { title: string; url: string }[] };
export const postSeo = (p: { seo?: unknown }, lang: string): PostSeo => ((p.seo as Record<string, PostSeo> | null)?.[lang] ?? {});

/** Published posts whose date has come (SEO articles are scheduled ahead, see scripts/blog-build.ts). */
const live = () => ({ published: true, OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] });

const inLang = (lang?: string) => (lang ? { OR: [{ langs: { isEmpty: true } }, { langs: { has: lang } }] } : {});

export async function getPosts(opts: { kind?: PostKind; topic?: string; take?: number; skip?: number; excludeId?: string; lang?: string } = {}) {
  await connection();
  return db.post.findMany({
    where: { AND: [live(), inLang(opts.lang)], ...(opts.kind ? { kind: opts.kind } : {}), ...(opts.topic ? { topic: opts.topic } : {}), ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}) },
    orderBy: { publishedAt: "desc" },
    take: opts.take,
    skip: opts.skip,
  });
}

export async function countPosts(opts: { kind?: PostKind; topic?: string; lang?: string } = {}) {
  await connection();
  return db.post.count({ where: { AND: [live(), inLang(opts.lang)], ...(opts.kind ? { kind: opts.kind } : {}), ...(opts.topic ? { topic: opts.topic } : {}) } });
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

/** Body text split into paragraphs on blank lines. */
export function paragraphs(text: string) {
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/** URL-safe slug from a title (Latin letters and digits; Cyrillic is transliterated). */
export function slugify(s: string) {
  const map: Record<string, string> = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya" };
  return s.toLowerCase().split("").map((c) => map[c] ?? c).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "post";
}

/*
 * Cached readers for the public article page. They read no cookies or request data, so the article is part of
 * the prerendered HTML (and of a crawler's first response) instead of streaming in after the footer.
 * A post scheduled for later shows up within an hour of its time (cacheLife "hours"); a deploy refreshes all.
 */
export async function getLivePost(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("posts");
  return db.post.findFirst({ where: { slug, ...live() } });
}

export async function getLivePosts(opts: { topic?: string; take?: number; excludeId?: string; lang?: string } = {}) {
  "use cache";
  cacheLife("hours");
  cacheTag("posts");
  return db.post.findMany({
    where: { AND: [live(), inLang(opts.lang)], ...(opts.topic ? { topic: opts.topic } : {}), ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}) },
    orderBy: { publishedAt: "desc" },
    take: opts.take,
  });
}

export async function getLiveSlugs(lang?: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("posts");
  return (await db.post.findMany({ where: { AND: [live(), inLang(lang)] }, select: { slug: true } })).map((p) => p.slug);
}

/** What an article tile shows, in one language (tiles are stored with each prerendered page that lists them). */
export type PostCardRow = Pick<PostRow, "id" | "slug" | "kind" | "cover" | "emoji" | "publishedAt" | "title" | "excerpt">;

/** The blog's first page without filters (newest first) and the number of posts out in the language. */
export async function blogFirstPage(lang: string, take: number) {
  "use cache";
  cacheLife("hours");
  cacheTag("posts");
  const where = { AND: [live(), inLang(lang)] };
  const [rows, total] = await Promise.all([
    db.post.findMany({ where, orderBy: { publishedAt: "desc" }, take, select: { id: true, slug: true, kind: true, cover: true, emoji: true, publishedAt: true, title: true, excerpt: true } }),
    db.post.count({ where }),
  ]);
  return { total, posts: rows.map((p): PostCardRow => ({ ...p, title: oneLang(p.title, lang), excerpt: oneLang(p.excerpt, lang) })) };
}

/** Questions and answers of /faq (managed in the admin). */
export const FAQ_TAG = "faq";
export async function faqItems(lang: Locale) {
  "use cache";
  cacheLife("hours");
  cacheTag(FAQ_TAG);
  const rows = await db.faqItem.findMany({ where: { active: true }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }], select: { question: true, answer: true } });
  return rows.map((i) => ({ q: t(i.question, lang), a: t(i.answer, lang) }));
}

/** Slugs of the blog posts that are out now (to drop links to articles that are still scheduled). */
export async function liveSlugs(lang?: string) {
  await connection();
  return (await db.post.findMany({ where: { AND: [live(), inLang(lang)] }, select: { slug: true } })).map((p) => p.slug);
}
