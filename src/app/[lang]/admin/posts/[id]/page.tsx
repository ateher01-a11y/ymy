import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { savePost } from "@/app/actions/content";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Locale } from "@/lib/i18n";

export default function EditPostPage({ params, searchParams }: PageProps<"/[lang]/admin/posts/[id]">) {
  return (
    <Suspense fallback={<div className="h-96" />}>
      <EditPost params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const field = "mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm";
const label = "block text-sm font-medium text-slate-700";

/** Article editor: texts are written for the current interface language; other languages fall back to English. */
async function EditPost({ params, searchParams }: { params: PageProps<"/[lang]/admin/posts/[id]">["params"]; searchParams: PageProps<"/[lang]/admin/posts/[id]">["searchParams"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  await requireAdmin(lang);
  const [dict, sp] = await Promise.all([getDictionary(lang), searchParams]);
  const post = id === "new" ? null : await db.post.findUnique({ where: { id } });
  if (id !== "new" && !post) notFound();
  const a = dict.content.admin;
  const txt = (v: unknown) => (v && typeof v === "object" ? ((v as Record<string, string>)[lang as Locale] ?? "") : "");
  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}/admin?tab=posts`} className="hover:underline">← {dict.admin.tabs.posts}</Link></nav>
      <h1 className="mb-2 text-2xl font-bold">{post ? a.editPost : a.newPost}</h1>
      <p className="mb-6 text-sm text-muted">{a.langHint.replace("{lang}", lang.toUpperCase())}</p>
      {sp.saved && <p className="mb-4 bg-emerald-50 px-3 py-2 text-sm text-emerald-700" role="status">{a.saved} {post?.published && <Link href={`/${lang}/blog/${post.slug}`} className="underline">{a.open}</Link>}</p>}
      {sp.error && <p className="mb-4 bg-red-50 px-3 py-2 text-sm text-ymyred" role="alert">{a.error}</p>}
      <form action={savePost} className="space-y-4 border border-line bg-white p-6" data-testid="post-form">
        <input type="hidden" name="lang" value={lang} />
        {post && <input type="hidden" name="id" value={post.id} />}
        <label className={label}>{a.title}<input name="title" required minLength={3} defaultValue={txt(post?.title)} className={field} /></label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={label}>{a.kind}
            <select name="kind" defaultValue={post?.kind ?? "BLOG"} className={field}>
              <option value="BLOG">{dict.content.kinds.BLOG}</option>
              <option value="NEWS">{dict.content.kinds.NEWS}</option>
            </select>
          </label>
          <label className={label}>{a.slug}<input name="slug" pattern="[a-z0-9-]*" defaultValue={post?.slug ?? ""} placeholder="auto" className={field} /></label>
          <label className={label}>{a.emoji}<input name="emoji" maxLength={8} defaultValue={post?.emoji ?? ""} placeholder="📰" className={field} /></label>
        </div>
        <label className={label}>{a.cover}<input name="cover" type="url" defaultValue={post?.cover ?? ""} placeholder="https://…" className={field} /></label>
        <label className={label}>{a.excerpt}<textarea name="excerpt" rows={2} defaultValue={txt(post?.excerpt)} className={field} /></label>
        <label className={label}>{a.body}<textarea name="body" required rows={14} defaultValue={txt(post?.body)} className={field} /></label>
        <p className="text-xs text-muted">{a.bodyHint}</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={post?.published ?? false} /> {a.publish}</label>
        <button className="bg-brand px-8 py-2.5 text-white">{a.save}</button>
      </form>
    </div>
  );
}
