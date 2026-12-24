import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, formatNumber, type Rates } from "@/lib/money";
import { INSURER_CONNECTED } from "@/config/payments";
import { getRates } from "@/lib/queries";
import { defaultFx } from "@/lib/fx-server";
import { pageMeta } from "@/lib/seo";
import { INSURANCE_RATES, insuranceFor } from "@/lib/trade-costs";
import { PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/insurance">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "insurance");
  return pageMeta({ lang, path: "/insurance", title: copy.title ?? dict.bx.insurance.title, description: copy.description ?? dict.bx.insurance.intro });
}

/** Cargo insurance: premium calculator and how a policy is bought for a deal's shipment. */
export default async function InsurancePage({ params, searchParams }: PageProps<"/[lang]/insurance">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const x = dict.bx.insurance;
  const copy = await pageCopy(lang, "insurance");
  const { rates } = await defaultFx(lang);
  return (
    <div className="space-y-8">
      <PageLd lang={lang} dict={dict} path="/insurance" name={x.title} description={x.intro} />
      <header>
        <h1 className="text-[30px] leading-tight text-black">{copy.h1 ?? x.title}</h1>
        <p className="mt-2 max-w-3xl text-muted">{copy.intro ?? x.intro}</p>
      </header>
      {/* The empty calculator (cached rates) is prerendered; the visitor's figures and fresh rates stream in over it. */}
      <Suspense fallback={<Calculator lang={lang} dict={dict} sp={{}} rates={rates} />}>
        <Visitor lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Visitor({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/insurance">["searchParams"] }) {
  const [sp, rates] = await Promise.all([searchParams, getRates()]);
  return <Calculator lang={lang} dict={dict} sp={sp} rates={rates} />;
}

function Calculator({ lang, dict, sp, rates }: { lang: Locale; dict: Dictionary; sp: Awaited<PageProps<"/[lang]/insurance">["searchParams"]>; rates: Rates }) {
  const x = dict.bx.insurance;
  const value = Number(sp.value) || 0;
  const freight = Number(sp.freight) || 0;
  const currency = typeof sp.cur === "string" && rates[sp.cur] ? sp.cur : "USD";
  const mode = typeof sp.mode === "string" && INSURANCE_RATES[sp.mode] != null ? sp.mode : "SEA";
  const q = value > 0 ? insuranceFor({ goods: value, freight, currency, mode, rates }) : null;
  const input = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm";
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <form className="space-y-3 border border-line p-5" action={`/${lang}/insurance`} data-testid="ins-calc">
        <h2 className="text-xl text-navy">{x.calc}</h2>
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <label className="block text-sm">{x.value}<input name="value" type="number" min="0" step="any" required defaultValue={value || ""} className={input} /></label>
          <label className="block text-sm">{x.currency}<select name="cur" defaultValue={currency} className={input}>{Object.keys(rates).sort().map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        <label className="block text-sm">{x.freight}<input name="freight" type="number" min="0" step="any" defaultValue={freight || ""} className={input} /></label>
        <label className="block text-sm">{x.mode}<select name="mode" defaultValue={mode} className={input}>{Object.keys(INSURANCE_RATES).map((m) => <option key={m} value={m}>{dict.bx.track.modes[m as keyof typeof dict.bx.track.modes] ?? m}</option>)}</select></label>
        <button className="bg-brand px-6 py-2.5 text-white">{x.calcGo}</button>
        {q && (
          <dl className="mt-3 space-y-1 bg-tile-light p-3 text-sm" data-testid="ins-result">
            <div className="flex justify-between"><dt>{x.insured}</dt><dd>{formatMoney(q.insured, currency, lang)}</dd></div>
            <div className="flex justify-between"><dt>{x.rate}</dt><dd>{formatNumber(q.ratePct, lang)}%</dd></div>
            <div className="flex justify-between text-base font-semibold"><dt>{x.premium}</dt><dd data-testid="ins-premium">{formatMoney(q.premium, currency, lang)}</dd></div>
          </dl>
        )}
        <p className="text-xs text-muted">{x.estimate}</p>
        {!INSURER_CONNECTED && <p className="bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="insurance-planned">{dict.launch.insurance}</p>}
      </form>
      <section className="space-y-3 text-sm">
        {INSURER_CONNECTED && <>
          <h2 className="text-xl text-navy">{x.howTitle}</h2>
          <ol className="list-decimal space-y-1 ps-5">{x.how.map((h) => <li key={h}>{h}</li>)}</ol>
        </>}
        <Link href={`/${lang}/account/deals`} className="inline-block text-brand hover:underline">{x.toDeals} →</Link>
      </section>
    </div>
  );
}
