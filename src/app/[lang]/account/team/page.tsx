import { Suspense } from "react";
import { notFound } from "next/navigation";
import { InviteForm } from "@/components/team-forms";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany } from "@/lib/seller";
import Link from "next/link";
import { saveBuyingRules, saveMemberLimit } from "@/app/actions/corporate";
import { budgetCurrencyOf } from "@/lib/approvals";
import { getRates } from "@/lib/queries";

export default async function TeamPage({ params }: PageProps<"/[lang]/account/team">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="text-2xl font-bold">{dict.team.title}</h1>
      <p className="mb-6 mt-1 text-slate-600">{dict.team.subtitle}</p>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Team lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Team({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company, role } = await requireCompany(lang);
  const t = dict.team;
  const [members, invites] = await Promise.all([
    db.membership.findMany({ where: { companyId: company.id }, include: { user: true } }),
    db.invitation.findMany({ where: { companyId: company.id, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }),
  ]);
  const roles = dict.account.roles;
  const c = dict.bx.corp;
  const manager = ["owner", "admin"].includes(role);
  const currencies = Object.keys(await getRates()).sort();
  const box = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-3" id="rules" data-testid="buying-rules">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{c.rulesTitle}</h2>
          <Link href={`/${lang}/account/spend`} className="text-sm text-blue-700 hover:underline">{c.spendTitle} →</Link>
        </div>
        <p className="mb-3 text-sm text-slate-600">{c.rulesHint}</p>
        {manager ? (
          <form action={saveBuyingRules} className="grid gap-3 text-sm sm:grid-cols-4">
            <input type="hidden" name="lang" value={lang} />
            <label className="block">{c.approvalLimit}<input name="approvalLimit" type="number" min="0" step="any" defaultValue={company.approvalLimit != null ? String(company.approvalLimit) : ""} className={box} data-testid="approval-limit" /></label>
            <label className="block">{c.budget}<input name="budgetMonthly" type="number" min="0" step="any" defaultValue={company.budgetMonthly != null ? String(company.budgetMonthly) : ""} className={box} /></label>
            <label className="block">{c.currency}<select name="budgetCurrency" defaultValue={budgetCurrencyOf(company)} className={box}>{currencies.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
            <button className="self-end rounded-md bg-blue-700 px-4 py-2 font-semibold text-white">{c.save}</button>
          </form>
        ) : (
          <p className="text-sm">{c.approvalLimit}: {company.approvalLimit != null ? `${String(company.approvalLimit)} ${budgetCurrencyOf(company)}` : "—"}</p>
        )}
      </section>
      <section className="rounded-lg border border-slate-200 bg-white lg:col-span-2">
        <h2 className="border-b border-slate-100 p-4 font-semibold">{t.members}</h2>
        {members.map((m) => (
          <div key={m.id} className="flex justify-between border-b border-slate-100 p-4 text-sm last:border-0">
            <span><b>{m.user.name}</b> · {m.user.email}</span>
            <span className="flex items-center gap-3 text-slate-600">
              {roles[m.role as keyof typeof roles] ?? m.role}
              {m.role === "member" && manager && (
                <form action={saveMemberLimit} className="flex items-center gap-1">
                  <input type="hidden" name="lang" value={lang} /><input type="hidden" name="membershipId" value={m.id} />
                  <input name="spendLimit" type="number" min="0" step="any" defaultValue={m.spendLimit != null ? String(m.spendLimit) : ""} placeholder={c.personalLimit} aria-label={c.personalLimit} className="w-32 rounded border border-slate-300 px-2 py-1 text-xs" />
                  <button className="rounded border border-slate-300 px-2 py-1 text-xs">{c.save}</button>
                </form>
              )}
              {m.role === "member" && !manager && m.spendLimit != null && <span className="text-xs">{c.personalLimit}: {String(m.spendLimit)}</span>}
            </span>
          </div>
        ))}
        {invites.length > 0 && (
          <>
            <h3 className="border-y border-slate-100 bg-slate-50 p-3 text-sm font-semibold">{t.pending}</h3>
            {invites.map((i) => (
              <div key={i.id} className="flex justify-between p-3 text-sm text-slate-600">
                <span>{i.email}</span><span>{roles[i.role as keyof typeof roles] ?? i.role}</span>
              </div>
            ))}
          </>
        )}
      </section>
      {["owner", "admin"].includes(role) && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="mb-3 font-semibold">{t.invite}</h2>
          <InviteForm lang={lang} t={t} roles={roles} />
        </section>
      )}
    </div>
  );
}
