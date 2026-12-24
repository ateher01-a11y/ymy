import { urlKey } from "@/lib/slug";
import { privateMeta } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { addActivity, addTask, toggleTask, updateContact } from "@/app/actions/crm";
import { VerifiedBadge } from "@/components/cards";
import { CrmNav, crmNote } from "@/components/crm-ui";
import { STAGES } from "@/lib/crm";
import { db } from "@/lib/db";
import { dealTotal } from "@/lib/deal";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { convert, countryName, formatMoney } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { requireCompany } from "@/lib/seller";

export const generateMetadata = privateMeta((d) => d.crm.title);

export default function ContactPage({ params }: PageProps<"/[lang]/crm/contacts/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
      <Contact params={params} />
    </Suspense>
  );
}

const card = "rounded-lg border border-slate-200 bg-white p-5";
const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";

async function Contact({ params }: { params: PageProps<"/[lang]/crm/contacts/[id]">["params"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, { company }, rates] = await Promise.all([getDictionary(lang), requireCompany(lang), getRates()]);
  const x = await db.crmContact.findFirst({
    where: { id, ownerCompanyId: company.id },
    include: {
      counterparty: true,
      activities: { include: { user: true }, orderBy: { createdAt: "desc" }, take: 100 },
      tasks: { include: { assignee: true }, orderBy: [{ done: "asc" }, { dueAt: "asc" }] },
    },
  });
  if (!x) notFound();
  const c = dict.crm;
  const [team, deals] = await Promise.all([
    db.membership.findMany({ where: { companyId: company.id }, include: { user: true } }),
    x.counterpartyId
      ? db.deal.findMany({
          where: { OR: [{ buyerId: company.id, sellerId: x.counterpartyId }, { sellerId: company.id, buyerId: x.counterpartyId, approval: null }] },
          include: { rfq: true },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
  ]);
  const cur = "USD";
  const turnover = deals.filter((d) => d.status !== "CANCELLED").reduce((s, d) => s + convert(dealTotal(d), d.currency, cur, rates), 0);
  const back = `/${lang}/crm/contacts/${x.id}`;
  const hidden = (
    <>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="contactId" value={x.id} />
    </>
  );
  const when = (d: Date) => new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" }).format(d);

  return (
    <div>
      <CrmNav lang={lang} c={c} active="board" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <header className={card}>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">{x.name}</h1>
              {x.counterparty?.verified && <VerifiedBadge label={dict.account.verified} />}
              <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">{c.stages[x.stage]}</span>
            </div>
            <div className="mt-1 text-sm text-slate-600">
              {x.country && countryName(x.country, lang)} · {x.counterparty ? `${c.onPlatform}: ${dict.auth.types[x.counterparty.type]}` : c.external} · {c.source}: {c.sources[x.source as keyof typeof c.sources] ?? x.source}
              {x.counterparty && <> · <Link href={`/${lang}/companies/${urlKey(x.counterparty)}`} className="text-blue-700">{c.openCompany} →</Link></>}
            </div>
          </header>

          <section className={card}>
            <h2 className="mb-3 font-semibold">{c.timeline}</h2>
            <form action={addActivity} className="mb-4 flex flex-wrap gap-2">
              {hidden}
              <select name="kind" aria-label={c.timeline} className="rounded-md border border-slate-300 px-2 py-2 text-sm">
                {(["NOTE", "CALL", "EMAIL", "MEETING"] as const).map((k) => <option key={k} value={k}>{c.kind[k]}</option>)}
              </select>
              <input name="body" required placeholder={c.activityPh} aria-label={c.activityPh} className="min-w-64 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm" />
              <button className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white">{c.addActivity}</button>
            </form>
            <ul className="space-y-2 text-sm">
              {x.activities.map((a) => (
                <li key={a.id} className="border-s-2 border-slate-200 ps-3">
                  <div className="text-xs text-slate-500">{when(a.createdAt)} · {c.kind[a.kind]}{a.user ? ` · ${a.user.name}` : ""}</div>
                  <div className={a.kind === "SYSTEM" ? "text-slate-600" : ""}>{crmNote(a.body, c)}</div>
                </li>
              ))}
            </ul>
          </section>

          <section className={card}>
            <h2 className="mb-3 font-semibold">{c.deals}</h2>
            {deals.length === 0 ? <p className="text-sm text-slate-500">{c.noDeals}</p> : (
              <>
                <p className="mb-2 text-sm">{c.turnover}: <b>{formatMoney(turnover, cur, lang)}</b></p>
                {deals.map((d) => (
                  <Link key={d.id} href={`/${lang}/deals/${d.id}`} className="flex justify-between border-t border-slate-100 py-2 text-sm hover:bg-slate-50">
                    <span>{d.rfq?.title ?? d.id}</span>
                    <span>{formatMoney(dealTotal(d), d.currency, lang)} · {dict.deal.status[d.status]}</span>
                  </Link>
                ))}
              </>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <form action={updateContact} className={`${card} space-y-2 text-sm`}>
            {hidden}
            <label className="block">{c.move}
              <select name="stage" defaultValue={x.stage} className={input}>{STAGES.map((s) => <option key={s} value={s}>{c.stages[s]}</option>)}</select>
            </label>
            <label className="block">{c.manager}
              <select name="managerId" defaultValue={x.managerId ?? ""} className={input}>
                <option value="">{c.noManager}</option>
                {team.map((m) => <option key={m.userId} value={m.userId}>{m.user.name ?? m.user.email}</option>)}
              </select>
            </label>
            <label className="block">{c.contactPerson}<input name="contactPerson" defaultValue={x.contactPerson ?? ""} className={input} /></label>
            <label className="block">{c.email}<input name="email" type="email" defaultValue={x.email ?? ""} className={input} /></label>
            <label className="block">{c.phone}<input name="phone" defaultValue={x.phone ?? ""} className={input} /></label>
            <label className="block">{c.tags}<input name="tags" defaultValue={x.tags.join(", ")} className={input} /></label>
            <button className="rounded-md border border-slate-300 px-3 py-1.5">{c.save}</button>
          </form>

          <section className={`${card} text-sm`}>
            <h2 className="mb-2 font-semibold">{c.tasks}</h2>
            {x.tasks.map((t) => (
              <form key={t.id} action={toggleTask} className="flex items-center gap-2 border-b border-slate-100 py-1.5">
                <input type="hidden" name="lang" value={lang} />
                <input type="hidden" name="taskId" value={t.id} />
                <input type="hidden" name="back" value={back} />
                <button className="rounded border border-slate-300 px-1.5 text-xs" aria-label={t.done ? c.reopen : c.done}>{t.done ? "↺" : "✓"}</button>
                <span className={t.done ? "text-slate-400 line-through" : ""}>{t.title}</span>
                <span className="ms-auto text-xs text-slate-500">{t.dueAt ? new Intl.DateTimeFormat(lang, { dateStyle: "short" }).format(t.dueAt) : ""} {t.assignee?.name}</span>
              </form>
            ))}
            <form action={addTask} className="mt-3 space-y-2">
              {hidden}
              <input type="hidden" name="back" value={back} />
              <input name="title" required placeholder={c.taskPh} aria-label={c.taskTitle} className={input} />
              <div className="flex gap-2">
                <input name="dueAt" type="date" aria-label={c.due} className={input} />
                <select name="assigneeId" aria-label={c.assignee} className={input}>
                  {team.map((m) => <option key={m.userId} value={m.userId}>{m.user.name ?? m.user.email}</option>)}
                </select>
              </div>
              <button className="rounded-md bg-blue-700 px-3 py-1.5 font-semibold text-white">{c.addTask}</button>
            </form>
          </section>
        </aside>
      </div>
    </div>
  );
}
