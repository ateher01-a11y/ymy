import { privateMeta } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { addTask, toggleTask } from "@/app/actions/crm";
import { CrmNav } from "@/components/crm-ui";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany } from "@/lib/seller";

export const generateMetadata = privateMeta((d) => d.crm.tasks);

export default async function TasksPage({ params }: PageProps<"/[lang]/crm/tasks">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="text-2xl font-bold">{dict.crm.tasks}</h1>
      <div className="mt-4"><CrmNav lang={lang} c={dict.crm} active="tasks" /></div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Tasks lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Tasks({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company, user } = await requireCompany(lang);
  const c = dict.crm;
  const [tasks, team] = await Promise.all([
    db.crmTask.findMany({ where: { ownerCompanyId: company.id }, include: { contact: true, assignee: true }, orderBy: [{ done: "asc" }, { dueAt: "asc" }], take: 200 }),
    db.membership.findMany({ where: { companyId: company.id }, include: { user: true } }),
  ]);
  const input = "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <div className="max-w-3xl space-y-4">
      <form action={addTask} className="flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white p-4">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="back" value={`/${lang}/crm/tasks`} />
        <input name="title" required placeholder={c.taskPh} aria-label={c.taskTitle} className={`${input} min-w-64 flex-1`} />
        <input name="dueAt" type="date" aria-label={c.due} className={input} />
        <select name="assigneeId" defaultValue={user.id} aria-label={c.assignee} className={input}>
          {team.map((m) => <option key={m.userId} value={m.userId}>{m.user.name ?? m.user.email}</option>)}
        </select>
        <button className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white">{c.addTask}</button>
      </form>
      <div className="rounded-lg border border-slate-200 bg-white">
        {tasks.length === 0 && <p className="p-4 text-sm text-slate-500">{c.noTasks}</p>}
        {tasks.map((t) => (
          <form key={t.id} action={toggleTask} className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 text-sm last:border-0">
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="taskId" value={t.id} />
            <input type="hidden" name="back" value={`/${lang}/crm/tasks`} />
            <button className="rounded border border-slate-300 px-1.5 text-xs" aria-label={t.done ? c.reopen : c.done}>{t.done ? "↺" : "✓"}</button>
            <span className={t.done ? "text-slate-400 line-through" : t.dueAt && t.dueAt < new Date() ? "text-red-700" : ""}>{t.title}</span>
            {t.contact && <Link href={`/${lang}/crm/contacts/${t.contact.id}`} className="text-xs text-blue-700">{t.contact.name}</Link>}
            <span className="ms-auto text-xs text-slate-500">{t.dueAt ? new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(t.dueAt) : ""} · {t.assignee?.name ?? "—"}</span>
          </form>
        ))}
      </div>
    </div>
  );
}
