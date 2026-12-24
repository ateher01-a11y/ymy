"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin";
import { hasLocale, type Locale } from "@/lib/i18n";
import { countryCodes } from "@/lib/countries";
import { FAQ_TAG, slugify } from "@/lib/content";
import { notifyInquiry } from "@/lib/support";

const langOf = (fd: FormData): Locale => (hasLocale(String(fd.get("lang"))) ? (String(fd.get("lang")) as Locale) : "en");
const opt = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v === "" ? undefined : v;
};

export type InquiryState = { ok?: boolean; error?: "invalid" };

const inquirySchema = z.object({
  kind: z.enum(["SUPPLIER", "CONTACT", "QUESTION"]),
  name: z.string().trim().min(2).max(120),
  company: z.string().trim().max(200).optional(),
  email: z.email().max(200),
  phone: z.string().trim().max(40).optional(),
  country: z.string().refine((c) => countryCodes.includes(c)).optional(),
  message: z.string().trim().max(4000).optional(),
});

/** Public forms: supplier application, contacts, question for the Q&A page. */
export async function sendInquiry(_prev: InquiryState, fd: FormData): Promise<InquiryState> {
  // Bots fill the hidden field; pretend success.
  if (opt(fd, "website")) return { ok: true };
  const d = inquirySchema.safeParse({
    kind: fd.get("kind"), name: fd.get("name"), company: opt(fd, "company"), email: String(fd.get("email") ?? "").trim(),
    phone: opt(fd, "phone"), country: opt(fd, "country"), message: opt(fd, "message"),
  });
  if (!d.success || (d.data.kind !== "SUPPLIER" && !d.data.message)) return { error: "invalid" };
  const user = await getCurrentUser();
  const lead = await db.inquiry.create({ data: { ...d.data, lang: langOf(fd), userId: user?.id } });
  await notifyInquiry(lead);
  return { ok: true };
}

/** Merge the text for one language into a localized JSON field. */
function withLang(prev: Prisma.JsonValue | null | undefined, lang: string, text: string | undefined) {
  const base = prev && typeof prev === "object" && !Array.isArray(prev) ? { ...(prev as Record<string, string>) } : {};
  if (text) base[lang] = text;
  else delete base[lang];
  return base;
}

const postSchema = z.object({
  title: z.string().trim().min(3).max(200),
  slug: z.string().trim().max(80).regex(/^[a-z0-9-]*$/).optional(),
  kind: z.enum(["BLOG", "NEWS"]),
  excerpt: z.string().trim().max(500).optional(),
  body: z.string().trim().min(10).max(50000),
  cover: z.url({ protocol: /^https?$/ }).optional(),
  emoji: z.string().trim().max(8).optional(),
  published: z.boolean(),
});

/** Create or edit an article; texts are saved for the admin's current language. */
export async function savePost(fd: FormData) {
  const lang = langOf(fd);
  const admin = await requireAdmin(lang);
  const id = opt(fd, "id");
  const d = postSchema.safeParse({
    title: fd.get("title"), slug: opt(fd, "slug"), kind: fd.get("kind"), excerpt: opt(fd, "excerpt"), body: fd.get("body"),
    cover: opt(fd, "cover"), emoji: opt(fd, "emoji"), published: fd.get("published") === "on",
  });
  if (!d.success) redirect(`/${lang}/admin/posts/${id ?? "new"}?error=1`);
  const p = d.data;
  const prev = id ? await db.post.findUnique({ where: { id } }) : null;
  let slug = p.slug || prev?.slug || slugify(p.title);
  if (await db.post.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) } })) slug = `${slug}-${Date.now().toString(36)}`;
  const data = {
    slug, kind: p.kind,
    title: withLang(prev?.title, lang, p.title),
    excerpt: withLang(prev?.excerpt, lang, p.excerpt),
    body: withLang(prev?.body, lang, p.body),
    cover: p.cover ?? null, emoji: p.emoji ?? null, published: p.published,
    publishedAt: p.published ? prev?.publishedAt ?? new Date() : prev?.publishedAt ?? null,
  };
  const post = prev ? await db.post.update({ where: { id: prev.id }, data }) : await db.post.create({ data: { ...data, authorId: admin.id } });
  revalidatePath(`/${lang}/blog`);
  updateTag("posts"); // the blog's list and articles are cached reads
  redirect(`/${lang}/admin/posts/${post.id}?saved=1`);
}

export async function saveFaqItem(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const id = opt(fd, "id");
  const q = z.string().trim().min(3).max(500).safeParse(fd.get("question"));
  const a = z.string().trim().min(3).max(5000).safeParse(fd.get("answer"));
  const sort = Number(fd.get("sort") ?? 0) || 0;
  if (!q.success || !a.success) redirect(`/${lang}/admin?tab=faq&error=1`);
  const prev = id ? await db.faqItem.findUnique({ where: { id } }) : null;
  const data = { question: withLang(prev?.question, lang, q.data), answer: withLang(prev?.answer, lang, a.data), sort };
  if (prev) await db.faqItem.update({ where: { id: prev.id }, data });
  else await db.faqItem.create({ data });
  updateTag(FAQ_TAG); // /faq shows the items from a cached read
  redirect(`/${lang}/admin?tab=faq&saved=1`);
}

export async function toggleFaqItem(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  await db.faqItem.update({ where: { id: String(fd.get("id")) }, data: { active: fd.get("active") === "1" } });
  updateTag(FAQ_TAG);
  redirect(`/${lang}/admin?tab=faq`);
}

export async function markInquiry(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  await db.inquiry.update({ where: { id: String(fd.get("id")) }, data: { done: fd.get("done") === "1" } });
  redirect(`/${lang}/admin?tab=inquiries`);
}
