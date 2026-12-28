import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { sendChat, translateMessage } from "@/app/actions/chat";
import { contextLink, translatorOn } from "@/lib/chat";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { requireCompany } from "@/lib/seller";

export async function generateMetadata({ params }: PageProps<"/[lang]/messages/[id]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.bx.chat.title, robots: { index: false } };
}

export default function ThreadPage(props: PageProps<"/[lang]/messages/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-200" />}>
      <ThreadPageBody {...props} />
    </Suspense>
  );
}

async function ThreadPageBody({ params }: PageProps<"/[lang]/messages/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-100" />}>
      <Thread lang={lang} dict={dict} id={id} />
    </Suspense>
  );
}

async function Thread({ lang, dict, id }: { lang: Locale; dict: Dictionary; id: string }) {
  const { company } = await requireCompany(lang);
  const cv = await db.conversation.findUnique({
    where: { id },
    include: { members: { include: { company: true } }, messages: { include: { company: true }, orderBy: { createdAt: "asc" }, take: 500 } },
  });
  if (!cv || !cv.members.some((m) => m.companyId === company.id)) notFound();
  // Opening the thread marks it read for this company.
  await db.conversationMember.update({ where: { conversationId_companyId: { conversationId: id, companyId: company.id } }, data: { lastReadAt: new Date() } });
  const c = dict.bx.chat;
  const others = cv.members.filter((m) => m.companyId !== company.id);
  let slug: string | null = null;
  if (cv.contextType === "PRODUCT" && cv.contextId) slug = (await db.product.findUnique({ where: { id: cv.contextId }, select: { slug: true } }))?.slug ?? null;
  const link = contextLink(cv.contextType, cv.contextId, slug);
  const userIds = [...new Set(cv.messages.map((m) => m.userId))];
  const users = new Map((await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const when = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" });
  const canTranslate = translatorOn();
  return (
    <div className="space-y-4">
      <Link href={`/${lang}/messages`} className="text-sm text-brand hover:underline">← {c.title}</Link>
      <header className="border border-line bg-tile-light px-4 py-3">
        <h1 className="text-xl font-semibold text-black">{others.map((o) => o.company.name).join(", ")}</h1>
        <div className="text-sm text-muted">
          {others.map((o) => countryName(o.company.country, lang)).join(", ")} · {cv.contextType ? `${c.about[cv.contextType as keyof typeof c.about] ?? ""}: ` : ""}
          {link ? <Link href={`/${lang}${link}`} className="text-brand hover:underline">{cv.subject}</Link> : cv.subject}
        </div>
      </header>
      <div className="max-h-[60vh] space-y-3 overflow-y-auto border border-line p-4" data-testid="chat-messages">
        {cv.messages.length === 0 && <p className="text-sm text-muted">{c.noMessages}</p>}
        {cv.messages.map((m) => {
          const mine = m.companyId === company.id;
          const tr = ((m.translations ?? {}) as Record<string, string>)[lang];
          const foreign = !!m.lang && m.lang !== lang;
          return (
            <div key={m.id} className={`max-w-[85%] px-3 py-2 text-sm ${mine ? "ms-auto bg-blue-50" : "bg-slate-100"}`} data-testid="chat-message">
              <div className="text-[11px] text-slate-500">{m.company.name} · {users.get(m.userId) ?? "—"} · {when.format(m.createdAt)}</div>
              <div className="whitespace-pre-line">{m.body}</div>
              {tr && <div className="mt-1 border-t border-slate-300 pt-1 text-slate-700" data-testid="chat-translation"><span className="text-[11px] text-slate-500">{c.translated}:</span> {tr}</div>}
              {!mine && foreign && !tr && (
                canTranslate ? (
                  <form action={translateMessage} className="mt-1">
                    <input type="hidden" name="lang" value={lang} />
                    <input type="hidden" name="messageId" value={m.id} />
                    <button className="text-[11px] text-brand hover:underline">{c.translate}</button>
                  </form>
                ) : (
                  <a className="mt-1 inline-block text-[11px] text-brand hover:underline" target="_blank" rel="noopener noreferrer" href={`https://translate.google.com/?sl=auto&tl=${lang}&text=${encodeURIComponent(m.body.slice(0, 1500))}&op=translate`}>{c.translateExternal}</a>
                )
              )}
            </div>
          );
        })}
      </div>
      <form action={sendChat} className="flex gap-2">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="conversationId" value={cv.id} />
        <textarea name="body" required rows={2} placeholder={c.placeholder} aria-label={c.placeholder} className="w-full border border-blue-300 px-3 py-2 text-sm" data-testid="chat-input" />
        <button className="self-end bg-brand px-5 py-2 text-white" data-testid="chat-send">{c.send}</button>
      </form>
      <p className="text-xs text-muted">{canTranslate ? c.autoNote : c.noAutoNote}</p>
    </div>
  );
}
