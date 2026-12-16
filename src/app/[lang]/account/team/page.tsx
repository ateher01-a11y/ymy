import { Suspense } from "react";
import { notFound } from "next/navigation";
import { InviteForm } from "@/components/team-forms";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany } from "@/lib/seller";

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
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="rounded-lg border border-slate-200 bg-white lg:col-span-2">
        <h2 className="border-b border-slate-100 p-4 font-semibold">{t.members}</h2>
        {members.map((m) => (
          <div key={m.id} className="flex justify-between border-b border-slate-100 p-4 text-sm last:border-0">
            <span><b>{m.user.name}</b> · {m.user.email}</span>
            <span className="text-slate-600">{roles[m.role as keyof typeof roles] ?? m.role}</span>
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
