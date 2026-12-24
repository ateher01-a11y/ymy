import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { CompanyForm } from "@/components/auth-forms";
import { VerifiedBadge } from "@/components/cards";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";

export default async function AccountPage({ params, searchParams }: PageProps<"/[lang]/account">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">{dict.account.title}</h1>
      <Suspense fallback={null}><ClaimedNote lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Account lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Account({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const membership = user.memberships[0];
  if (!membership) return null;
  const c = membership.company;
  const productCount = await db.product.count({ where: { companyId: c.id } });
  const a = dict.account;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
        <h2 className="mb-4 font-semibold">{a.profile}</h2>
        <CompanyForm
          lang={lang}
          t={dict.auth}
          a={a}
          company={{
            id: c.id,
            name: c.name,
            city: c.city ?? "",
            regNumber: c.regNumber ?? "",
            website: c.website ?? "",
            description: t(c.description, lang),
          }}
        />
      </section>
      <aside className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm">
          <div className="text-lg font-semibold">{c.name}</div>
          <div className="text-slate-600">
            {dict.auth.types[c.type]} · {countryName(c.country, lang)}
          </div>
          <dl className="mt-4 space-y-2">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{a.status}</dt>
              <dd>{c.verified ? <VerifiedBadge label={a.verified} /> : <span className="text-amber-700">{a.pending}</span>}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{a.role}</dt>
              <dd>{a.roles[membership.role as keyof typeof a.roles] ?? membership.role}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{a.products}</dt>
              <dd>{productCount}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{a.rating}</dt>
              <dd>{c.rating ? `${Number(c.rating).toFixed(1)} · ${c.dealsDone} ${a.deals}` : a.noRating}</dd>
            </div>
          </dl>
          <Link href={`/${lang}/account/security`} className="mt-4 inline-block text-blue-700">{dict.security.title}{!user.emailVerifiedAt && <span className="text-amber-700"> · {dict.security.notConfirmed}</span>}</Link>
          {!c.verified && (
            <div className="mt-4 rounded bg-amber-50 p-3 text-xs text-amber-800">
              {a.pendingHint}{" "}
              <Link href={`/${lang}/account/verification`} className="font-semibold underline">{dict.verification.request} →</Link>
            </div>
          )}
          <div className="mt-4 flex flex-col gap-1">
            {["MANUFACTURER", "SUPPLIER", "PLATFORM"].includes(c.type) && (
              <>
                <Link href={`/${lang}/account/products`} className="font-medium text-blue-700">{dict.myProducts.manage} →</Link>
                <Link href={`/${lang}/account/terms`} className="font-medium text-blue-700">{dict.terms.title} →</Link>
              </>
            )}
            <Link href={`/${lang}/account/service-rates`} className="font-medium text-blue-700" data-testid="account-service-rates">{dict.partnerRates.title} →</Link>
            <Link href={`/${lang}/crm`} className="font-medium text-blue-700">{dict.crm.title} →</Link>
            <Link href={`/${lang}/account/team`} className="font-medium text-blue-700">{dict.team.title} →</Link>
            <Link href={`/${lang}/account/spend`} className="font-medium text-blue-700" data-testid="account-spend">{dict.bx.corp.menu} →</Link>
            <Link href={`/${lang}/messages`} className="font-medium text-blue-700">{dict.bx.chat.menu} →</Link>
            <Link href={`/${lang}/cart/quick`} className="font-medium text-blue-700">{dict.bx.quick.menu} →</Link>
            <Link href={`/${lang}/account/alerts`} className="font-medium text-blue-700">{dict.bx.alerts.menu} →</Link>
            <Link href={`/${lang}/freight/tenders?tab=mine`} className="font-medium text-blue-700">{dict.bx.ft.menu} →</Link>
            <Link href={`/${lang}/finance`} className="font-medium text-blue-700">{dict.bx.finance.title} →</Link>
            <Link href={`/${lang}/account/integrations`} className="font-medium text-blue-700">{dict.integrations.title} →</Link>
            <Link href={`/${lang}/account/manager`} className="font-medium text-blue-700" data-testid="account-manager">💬 {a.manager} →</Link>
            <Link href={`/${lang}/account/agents`} className="font-medium text-blue-700" data-testid="account-agents">🤖 {dict.agents.title} →</Link>
            <Link href={`/${lang}/account/rfqs`} className="font-medium text-blue-700">{dict.nav.rfqs} →</Link>
            <Link href={`/${lang}/account/deals`} className="font-medium text-blue-700">{dict.nav.deals} →</Link>
            <Link href={`/${lang}/account/logistics`} className="font-medium text-blue-700">{dict.myLogistics.title} →</Link>
            <Link href={`/${lang}/companies/${urlKey(c)}`} className="font-medium text-blue-700">{a.publicPage} →</Link>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600">
          {user.name} · {user.email}
        </div>
      </aside>
    </div>
  );
}

/** After a producer page was claimed: what to do next (check the profile, add goods or a price list). */
async function ClaimedNote({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/account">["searchParams"] }) {
  const sp = await searchParams;
  if (typeof sp.claimed !== "string") return null;
  const t = dict.producers;
  return (
    <div role="status" className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900" data-testid="claimed-note">
      <div className="text-base font-semibold">{t.claimedTitle}</div>
      <p className="mt-1">{t.claimedText}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <Link href={`/${lang}/account/products/new`} className="rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white">{t.addProduct}</Link>
        <Link href={`/${lang}/account/integrations`} className="rounded-md border border-emerald-700 px-3 py-1.5 font-semibold text-emerald-800">{t.importPrice}</Link>
        <Link href={`/${lang}/account/terms`} className="rounded-md border border-emerald-700 px-3 py-1.5 font-semibold text-emerald-800">{t.setTerms}</Link>
      </div>
    </div>
  );
}
