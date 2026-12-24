import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { applyFinance } from "@/app/actions/finance";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { FINANCE_KINDS } from "@/lib/finance";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { pageMeta } from "@/lib/seo";
import { PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/finance">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "finance");
  return pageMeta({ lang, path: "/finance", title: copy.title ?? dict.bx.finance.title, description: copy.description ?? dict.bx.finance.intro });
}

/** Trade finance: deferred payment for buyers, factoring for exporters, L/C, guarantees, freight financing. */
export default async function FinancePage({ params, searchParams }: PageProps<"/[lang]/finance">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const f = dict.bx.finance;
  const copy = await pageCopy(lang, "finance");
  return (
    <div className="space-y-8">
      <PageLd lang={lang} dict={dict} path="/finance" name={f.title} description={f.intro} />
      <header>
        <h1 className="text-[30px] leading-tight text-black">{copy.h1 ?? f.title}</h1>
        <p className="mt-2 max-w-3xl text-muted">{copy.intro ?? f.intro}</p>
      </header>
      <div className="grid gap-4 md:grid-cols-3">
        {FINANCE_KINDS.map((k) => (
          <section key={k} className="border border-line p-5" data-testid={`fin-${k}`}>
            <h2 className="text-lg font-semibold text-navy">{f.kinds[k].title}</h2>
            <p className="mt-1 text-sm">{f.kinds[k].text}</p>
            <p className="mt-2 text-xs text-muted">{f.kinds[k].who}</p>
          </section>
        ))}
        <section className="border border-dashed border-line p-5 text-sm text-muted">{f.partners}</section>
      </div>
      <Suspense fallback={<div className="h-64" />}>
        <Apply lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Apply({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/finance">["searchParams"] }) {
  const [user, sp, rates] = await Promise.all([getCurrentUser(), searchParams, getRates()]);
  const f = dict.bx.finance;
  const company = user?.memberships[0]?.company;
  if (!company) return <p id="apply"><Link href={`/${lang}/login`} className="bg-brand px-5 py-2.5 text-white">{f.loginToApply}</Link></p>;
  const dealId = typeof sp.deal === "string" ? sp.deal : "";
  const deal = dealId ? await db.deal.findFirst({ where: { id: dealId, OR: [{ buyerId: company.id }, { sellerId: company.id }] } }) : null;
  const kind = typeof sp.kind === "string" && (FINANCE_KINDS as readonly string[]).includes(sp.kind) ? sp.kind : deal && deal.sellerId === company.id ? "FACTORING" : "DEFERRED";
  const mine = await db.financeRequest.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" }, take: 50 });
  const input = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm";
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <form id="apply" action={applyFinance} className="space-y-3 border border-line p-5" data-testid="finance-form">
        <h2 className="text-xl text-navy">{f.apply}</h2>
        {sp.err && <p className="bg-red-50 px-3 py-2 text-sm text-red-700">{f.error}</p>}
        <input type="hidden" name="lang" value={lang} />
        {deal && <input type="hidden" name="dealId" value={deal.id} />}
        {deal && <p className="text-sm">{f.forDeal} <Link href={`/${lang}/deals/${deal.id}`} className="text-brand hover:underline">{deal.id.slice(-6).toUpperCase()}</Link></p>}
        <label className="block text-sm">{f.kind}<select name="kind" defaultValue={kind} className={input}>{FINANCE_KINDS.map((k) => <option key={k} value={k}>{f.kinds[k].title}</option>)}</select></label>
        <div className="grid grid-cols-[1fr_8rem] gap-2">
          <label className="block text-sm">{f.amount}<input name="amount" type="number" min="1" step="any" required defaultValue={deal ? String(deal.goodsTotal) : ""} className={input} /></label>
          <label className="block text-sm">{f.currency}<select name="currency" defaultValue={deal?.currency ?? "USD"} className={input}>{Object.keys(rates).sort().map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        <label className="block text-sm">{f.term}<input name="termDays" type="number" min="0" max="720" defaultValue={kind === "DEFERRED" ? 30 : 90} className={input} /></label>
        <label className="block text-sm">{f.note}<textarea name="note" rows={3} className={input} /></label>
        <p className="text-xs text-muted">{f.consent}</p>
        <button className="bg-brand px-6 py-2.5 text-white" data-testid="finance-send">{f.send}</button>
      </form>
      <section id="mine" className="space-y-2">
        <h2 className="text-xl text-navy">{f.mine}</h2>
        {sp.sent && <p className="bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{f.sent}</p>}
        {mine.length === 0 && <p className="text-sm text-muted">{f.none}</p>}
        {mine.map((r) => (
          <div key={r.id} className="border border-line px-4 py-2 text-sm" data-testid="finance-row">
            <div className="flex justify-between gap-2"><b>{f.kinds[r.kind as keyof typeof f.kinds]?.title ?? r.kind}</b><span>{f.statuses[r.status as keyof typeof f.statuses] ?? r.status}</span></div>
            <div className="text-muted">{formatMoney(r.amount, r.currency, lang)}{r.termDays ? ` · ${r.termDays} ${dict.catalog.days}` : ""} · {new Intl.DateTimeFormat(lang, { dateStyle: "short" }).format(r.createdAt)}</div>
            {r.decision && <div className="text-xs">{r.decision}</div>}
          </div>
        ))}
      </section>
    </div>
  );
}
