import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { managerLetters, managerSend } from "@/app/actions/manager";
import { ManagerSendButton } from "@/components/manager-send";
import { dbAll as db } from "@/lib/db";
import { hasLocale, type Locale } from "@/lib/i18n";
import { accountForCompany, refreshAccount, telegramBotName } from "@/lib/manager";
import { mt } from "@/lib/manager/texts";
import { requireCompany } from "@/lib/seller";

/** Account → AI manager: the company's personal YMY assistant, its card checklist and the whole correspondence. */
export default async function ManagerPage({ params }: PageProps<"/[lang]/account/manager">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    <div>
      <h1 className="mb-2 text-[30px] leading-tight text-black">🤖 {mt(lang).title}</h1>
      <p className="mb-6 max-w-3xl text-sm text-muted">{mt(lang).intro}</p>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
        <Manager lang={lang} />
      </Suspense>
    </div>
  );
}

async function Manager({ lang }: { lang: Locale }) {
  const { company } = await requireCompany(lang);
  const m = mt(lang);
  const a0 = await accountForCompany(company.id);
  if (!a0) return null;
  const { account: a, audit } = await refreshAccount(a0);
  const messages = await db.managerMessage.findMany({ where: { accountId: a.id, direction: { in: ["in", "out"] }, status: { in: ["sent", "failed", "skipped"] } }, orderBy: { createdAt: "asc" }, take: 200 });
  await db.notification.updateMany({ where: { companyId: company.id, event: "manager", readAt: null }, data: { readAt: new Date() } }).catch(() => null);
  const bot = await telegramBotName();
  const when = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" });
  const issues = audit ? [...audit.company, ...audit.products].sort((x, y) => y.weight - x.weight).slice(0, 12) : [];
  const score = audit?.score ?? 0;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]" data-testid="manager-page">
      <section className="border border-line bg-white p-4">
        <div className="max-h-[560px] space-y-2 overflow-y-auto text-sm" data-testid="manager-history">
          {messages.map((x, i) => (
            <div key={x.id} id={i === messages.length - 1 ? "last" : undefined} className={x.direction === "in" ? "ms-auto max-w-[85%] bg-slate-100 px-3 py-2" : x.author === "operator" ? "max-w-[85%] bg-emerald-50 px-3 py-2" : "max-w-[85%] bg-blue-50 px-3 py-2"}>
              <div className="text-xs text-muted">
                {x.direction === "in" ? m.you : x.author === "operator" ? m.owner : m.bot} · {when.format(x.createdAt)} · {x.channel}
                {x.subject ? ` · ${x.subject}` : ""}
              </div>
              <div className="whitespace-pre-line break-words">{x.text}</div>
            </div>
          ))}
        </div>
        <form action={managerSend} className="mt-4 space-y-2">
          <input type="hidden" name="lang" value={lang} />
          <textarea name="text" required rows={3} maxLength={8000} placeholder={m.placeholder} className="w-full border border-slate-300 px-3 py-2 text-sm" data-testid="manager-input" />
          <ManagerSendButton label={m.send} busy={m.thinking} />
        </form>
      </section>
      <aside className="space-y-4 text-sm">
        <div className="border border-line bg-white p-4">
          <div className="flex items-center justify-between"><span className="font-semibold">{m.score}</span><span className="text-lg font-bold" data-testid="manager-score">{score}%</span></div>
          <div className="mt-2 h-2 bg-slate-100"><div className={`h-2 ${score >= 80 ? "bg-emerald-500" : score >= 50 ? "bg-amber-500" : "bg-ymyred"}`} style={{ width: `${score}%` }} /></div>
          <h2 className="mt-4 font-semibold">{m.todo}</h2>
          {issues.length === 0 && <p className="text-muted">{m.allGood}</p>}
          <ul className="mt-2 space-y-2">
            {issues.map((i) => (
              <li key={i.id} className="border-b border-line pb-2 last:border-0">
                {i.product && <b>{i.product}: </b>}
                {i.text} <Link href={i.editUrl} className="text-brand hover:underline">{m.open} →</Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-2 border border-line bg-white p-4">
          {a.email && <p className="text-muted">{m.email} {a.email}</p>}
          {a.telegramChatId ? <p className="text-emerald-700">✓ {m.telegramOn}</p> : bot && <a href={`https://t.me/${bot}?start=m_${a.key}`} target="_blank" rel="noopener" className="inline-block border border-brand px-3 py-1 text-brand hover:bg-brand hover:text-white" data-testid="manager-telegram">{m.telegram}</a>}
          <form action={managerLetters}>
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="on" value={a.optOut ? "1" : "0"} />
            <button className="text-xs text-muted underline">{a.optOut ? m.resume : m.stopButton}</button>
          </form>
        </div>
      </aside>
    </div>
  );
}
