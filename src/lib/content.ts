import "server-only";
import { connection } from "next/server";
import type { PostKind } from "@prisma/client";
import { db } from "@/lib/db";

export async function getPosts(opts: { kind?: PostKind; take?: number; excludeId?: string } = {}) {
  await connection();
  return db.post.findMany({
    where: { published: true, ...(opts.kind ? { kind: opts.kind } : {}), ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}) },
    orderBy: { publishedAt: "desc" },
    take: opts.take,
  });
}
export type PostRow = Awaited<ReturnType<typeof getPosts>>[number];

export async function getPost(slug: string) {
  await connection();
  return db.post.findFirst({ where: { slug, published: true } });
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
