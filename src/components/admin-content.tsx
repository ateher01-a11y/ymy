import Link from "next/link";
import { markInquiry, saveFaqItem, toggleFaqItem } from "@/app/actions/content";
import { db } from "@/lib/db";
import { t, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";

const card = "border border-line bg-white";
const field = "mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm";

/** Articles and news: list with status; editing is on its own page. */
export async function AdminPosts({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const a = dict.content.admin;
  const posts = await db.post.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium" });
  return (
    <div className="space-y-4">
      <Link href={`/${lang}/admin/posts/new`} className="inline-block bg-brand px-5 py-2.5 text-sm text-white">+ {a.newPost}</Link>
      <div className={card}>
        {posts.length === 0 && <p className="p-4 text-sm text-muted">{a.noPosts}</p>}
        {posts.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3 text-sm last:border-0" data-testid="admin-post">
            <div>
              <Link href={`/${lang}/admin/posts/${p.id}`} className="font-medium text-navy hover:underline">{p.emoji ?? "📰"} {t(p.title, lang)}</Link>
              <div className="text-xs text-muted">{dict.content.kinds[p.kind]} · /{p.slug} · {date.format(p.createdAt)} · {Object.keys(p.title as object).join(", ")}</div>
            </div>
            <span className={`px-2 py-0.5 text-xs ${p.published ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{p.published ? a.published : a.draft}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Questions and answers page items, texts for the admin's current language. */
export async function AdminFaq({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const a = dict.content.admin;
  const items = await db.faqItem.findMany({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
  const hidden = <input type="hidden" name="lang" value={lang} />;
  const form = (it?: (typeof items)[number]) => (
    <form action={saveFaqItem} className="grid gap-2 sm:grid-cols-[1fr_2fr_80px_auto] sm:items-end">
      {hidden}
      {it && <input type="hidden" name="id" value={it.id} />}
      <label className="text-xs text-muted">{a.question}<input name="question" required defaultValue={it ? t(it.question, lang) : ""} className={field} /></label>
      <label className="text-xs text-muted">{a.answer}<textarea name="answer" required rows={2} defaultValue={it ? t(it.answer, lang) : ""} className={field} /></label>
      <label className="text-xs text-muted">{a.sort}<input name="sort" type="number" defaultValue={it?.sort ?? items.length} className={field} /></label>
      <button className="bg-brand px-4 py-2 text-sm text-white">{it ? a.save : a.add}</button>
    </form>
  );
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{a.faqHint}</p>
      <div className={`${card} p-4`}>{form()}</div>
      {items.map((it) => (
        <div key={it.id} className={`${card} p-4 ${it.active ? "" : "opacity-60"}`} data-testid="admin-faq">
          {form(it)}
          <form action={toggleFaqItem} className="mt-2">{hidden}<input type="hidden" name="id" value={it.id} /><input type="hidden" name="active" value={it.active ? "0" : "1"} />
            <button className="text-xs text-muted hover:text-ymyred">{it.active ? a.hide : a.show}</button>
          </form>
        </div>
      ))}
    </div>
  );
}

/** Messages from the site forms: supplier applications, contacts, questions. */
export async function AdminInquiries({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const a = dict.content.admin;
  const items = await db.inquiry.findMany({ orderBy: [{ done: "asc" }, { createdAt: "desc" }], take: 200 });
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className={card}>
      {items.length === 0 && <p className="p-4 text-sm text-muted">{a.noInquiries}</p>}
      {items.map((i) => (
        <div key={i.id} className={`flex flex-wrap items-start justify-between gap-3 border-b border-line p-4 text-sm last:border-0 ${i.done ? "opacity-60" : ""}`} data-testid="admin-inquiry">
          <div>
            <div className="text-xs text-muted">{a.kinds[i.kind]} · {date.format(i.createdAt)}{i.lang ? ` · ${i.lang}` : ""}</div>
            <div className="font-medium">{i.name}{i.company ? `, ${i.company}` : ""}{i.country ? ` · ${countryName(i.country, lang)}` : ""}</div>
            <div>{i.email && <a href={`mailto:${i.email}`} className="text-brand">{i.email}</a>}{i.email && i.phone ? " · " : ""}{i.phone}{i.chatId && <> · <Link href={`/${lang}/admin?tab=chats&chat=${i.chatId}`} className="text-brand">💬</Link></>}</div>
            {i.message && <p className="mt-1 whitespace-pre-line text-slate-700">{i.message}</p>}
          </div>
          <form action={markInquiry}>
            <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={i.id} /><input type="hidden" name="done" value={i.done ? "0" : "1"} />
            <button className="border border-line px-3 py-1 text-xs hover:border-navy">{i.done ? a.reopen : a.done}</button>
          </form>
        </div>
      ))}
    </div>
  );
}
