import { privateMeta } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { moveStage, toggleTask } from "@/app/actions/crm";
import { CrmNav } from "@/components/crm-ui";
import { STAGES } from "@/lib/crm";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { requireCompany } from "@/lib/seller";

export const generateMetadata = privateMeta((d) => d.crm.title);

export default async function CrmPage({ params, searchParams }: PageProps<"/[lang]/crm">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="text-2xl font-bold">{dict.crm.title}</h1>
      <p className="mb-4 mt-1 text-slate-600">{dict.crm.subtitle}</p>
      <CrmNav lang={lang} c={dict.crm} active="board" />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
        <Board lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Board({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/crm">["searchParams"] }) {
  const { company, user } = await requireCompany(lang);
  const mine = (await searchParams).mine === "1";
  const c = dict.crm;
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const [contacts, tasks] = await Promise.all([
    db.crmContact.findMany({
      where: { ownerCompanyId: company.id, ...(mine ? { managerId: user.id } : {}) },
      include: { manager: true, counterparty: true, _count: { select: { tasks: { where: { done: false } } } } },
      orderBy: { updatedAt: "desc" },
    }),
    db.crmTask.findMany({
      where: { ownerCompanyId: company.id, done: false, assigneeId: user.id, OR: [{ dueAt: { lte: endOfToday } }, { dueAt: null }] },
      include: { contact: true },
      orderBy: { dueAt: "asc" },
      take: 10,
    }),
  ]);
  const chip = (on: boolean) => `rounded px-2 py-1 text-xs ${on ? "bg-slate-800 text-white" : "bg-white text-slate-600 border border-slate-300"}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/${lang}/crm`} className={chip(!mine)}>{c.all}</Link>
        <Link href={`/${lang}/crm?mine=1`} className={chip(mine)}>{c.mine}</Link>
        <span className="ms-auto text-sm text-slate-500">{contacts.length} {c.count}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        {STAGES.map((stage) => {
          const col = contacts.filter((x) => x.stage === stage);
          return (
            <section key={stage} className="min-w-0 rounded-lg bg-slate-100 p-2">
              <h2 className="mb-2 flex justify-between px-1 text-sm font-semibold">{c.stages[stage]} <span className="text-slate-500">{col.length}</span></h2>
              <div className="space-y-2">
                {col.map((x) => (
                  <article key={x.id} className="rounded-md border border-slate-200 bg-white p-2 text-sm shadow-sm">
                    <Link href={`/${lang}/crm/contacts/${x.id}`} className="font-medium hover:text-blue-700 hover:underline">{x.name}</Link>
                    <div className="text-xs text-slate-500">
                      {x.country && countryName(x.country, lang)}
                      {x.counterparty ? ` · ${dict.auth.types[x.counterparty.type]}` : ` · ${c.external}`}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{x.manager?.name ?? c.noManager}{x._count.tasks > 0 && ` · ☑ ${x._count.tasks}`}</div>
                    {x.tags.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{x.tags.map((t) => <span key={t} className="rounded bg-slate-100 px-1 text-[10px]">{t}</span>)}</div>}
                    <form action={moveStage} className="mt-2 flex gap-1">
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="contactId" value={x.id} />
                      {mine && <input type="hidden" name="mine" value="1" />}
                      <select name="stage" defaultValue={x.stage} aria-label={c.move} className="min-w-0 flex-1 rounded border border-slate-300 px-1 py-0.5 text-xs">
                        {STAGES.map((s) => <option key={s} value={s}>{c.stages[s]}</option>)}
                      </select>
                      <button className="rounded bg-slate-200 px-2 text-xs" aria-label={c.move}>→</button>
                    </form>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {contacts.length === 0 && <p className="text-slate-500">{c.empty}</p>}
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-2 font-semibold">{c.dueToday}</h2>
        {tasks.length === 0 ? <p className="text-sm text-slate-500">{c.noTasks}</p> : tasks.map((t) => (
          <form key={t.id} action={toggleTask} className="flex items-center gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="taskId" value={t.id} />
            <input type="hidden" name="back" value={`/${lang}/crm`} />
            <button className="rounded border border-slate-300 px-1.5 text-xs" aria-label={c.done}>✓</button>
            <span className={t.dueAt && t.dueAt < new Date() ? "text-red-700" : ""}>{t.title}</span>
            {t.contact && <Link href={`/${lang}/crm/contacts/${t.contact.id}`} className="text-xs text-blue-700">{t.contact.name}</Link>}
            {t.dueAt && <span className="ms-auto text-xs text-slate-500">{new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(t.dueAt)}</span>}
          </form>
        ))}
      </section>
    </div>
  );
}
