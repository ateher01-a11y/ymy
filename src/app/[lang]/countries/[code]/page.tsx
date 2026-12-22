import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { countryCodes } from "@/lib/countries";
import { db } from "@/lib/db";
import { UNIONS, VAT } from "@/lib/duties";
import { CITIES, cityName } from "@/lib/geo";
import { getDictionary, hasLocale, t as tr, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatNumber } from "@/lib/money";
import { countryFacts } from "@/lib/reference";
import { pageMeta } from "@/lib/seo";
import { JsonLd } from "@/components/site/json-ld";
import { countryLd } from "@/lib/structured-data";

const valid = (code: string) => /^[a-z]{2}$/.test(code) && countryCodes.includes(code.toUpperCase());

export async function generateMetadata({ params }: PageProps<"/[lang]/countries/[code]">): Promise<Metadata> {
  const { lang, code } = await params;
  if (!hasLocale(lang) || !valid(code)) return {};
  const r = (await getDictionary(lang)).bx.ref;
  const name = countryName(code.toUpperCase(), lang);
  return pageMeta({ lang, path: `/countries/${code}`, title: r.countryTitle.replace("{name}", name), description: r.countryIntro.replace("{name}", name) });
}

export default function CountryPage(props: PageProps<"/[lang]/countries/[code]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-200" />}>
      <CountryPageBody {...props} />
    </Suspense>
  );
}

async function CountryPageBody({ params }: PageProps<"/[lang]/countries/[code]">) {
  const { lang, code } = await params;
  if (!hasLocale(lang) || !valid(code)) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  const C = code.toUpperCase();
  const name = countryName(C, lang);
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ href: "/countries", label: r.countriesTitle }, { label: name }]} />
      <JsonLd data={countryLd(C, lang, name)} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{r.countryTitle.replace("{name}", name)}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{r.countryIntro.replace("{name}", name)}</p>
        <Link href={`/${lang}/export/${code}`} className="mt-2 inline-block text-sm text-brand hover:underline">{dict.bx.export.menu}: {name} →</Link>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-200" />}>
        <Body lang={lang} dict={dict} C={C} />
      </Suspense>
    </div>
  );
}

async function Body({ lang, dict, C }: { lang: Locale; dict: Dictionary; C: string }) {
  const r = dict.bx.ref;
  const [f, lanes] = await Promise.all([
    countryFacts(C),
    db.logisticsOffer.groupBy({ by: ["originCountry", "destCountry"], where: { active: true, OR: [{ originCountry: C }, { destCountry: C }] }, _count: true }),
  ]);
  const unions = Object.entries(UNIONS).filter(([, list]) => list.includes(C)).map(([u]) => u);
  const ports = CITIES.filter((c) => c.country === C && c.port);
  const cities = CITIES.filter((c) => c.country === C && !c.port);
  const partners = ["RU", "CN", "TR", "KZ", "IN", "AE", "DE", "UZ"].filter((x) => x !== C);
  const card = "border border-line bg-white p-5";
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-4">
        <Link href={`/${lang}/catalog?origin=${C}`} className={`${card} hover:border-brand`}><div className="text-xs text-muted">{r.products}</div><div className="text-2xl font-bold">{formatNumber(f.products, lang)}</div></Link>
        <div className={card}><div className="text-xs text-muted">{r.companies}</div><div className="text-2xl font-bold">{formatNumber(f.companies, lang)}</div></div>
        <div className={card}><div className="text-xs text-muted">{r.vat}</div><div className="text-2xl font-bold">{VAT[C] != null ? `${formatNumber(VAT[C], lang)}%` : "—"}</div></div>
        <div className={card}><div className="text-xs text-muted">{r.unions}</div><div className="text-lg font-bold">{unions.join(", ") || "—"}</div></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="mb-2 font-semibold">{r.topCategories}</h2>
          {f.categories.length === 0 ? <p className="text-sm text-muted">{r.noProducts}</p> : (
            <ul className="text-sm">{f.categories.map((c) => <li key={c.cat.id} className="flex justify-between border-b border-line py-1"><Link href={`/${lang}/catalog?origin=${C}&category=${c.cat.slug}`} className="hover:text-brand">{tr(c.cat.name, lang)}</Link><span className="text-muted">{c.n}</span></li>)}</ul>
          )}
        </section>
        <section className={card}>
          <h2 className="mb-1 font-semibold">{r.exports}</h2>
          <p className="mb-2 text-xs text-muted">{r.exportsHint}</p>
          {f.exports.length === 0 ? <p className="text-sm text-muted">—</p> : (
            <ol className="list-decimal ps-5 text-sm">{f.exports.map((e) => <li key={e.key}>{e.label} · {formatNumber(Math.round(e.usdM), lang)} M$ · #{e.rank} ({e.year})</li>)}</ol>
          )}
        </section>
      </div>
      <section className={card}>
        <h2 className="mb-2 font-semibold">{r.routes}</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          {partners.map((p) => <Link key={p} href={`/${lang}/routes/${C.toLowerCase()}-${p.toLowerCase()}`} className="border border-line px-2 py-1 hover:border-brand">{countryName(C, lang)} → {countryName(p, lang)}</Link>)}
          {partners.map((p) => <Link key={`in-${p}`} href={`/${lang}/routes/${p.toLowerCase()}-${C.toLowerCase()}`} className="border border-line px-2 py-1 hover:border-brand">{countryName(p, lang)} → {countryName(C, lang)}</Link>)}
        </div>
        {lanes.length > 0 && <p className="mt-2 text-xs text-muted">{r.lanesOnPlatform.replace("{n}", String(lanes.reduce((a, l) => a + l._count, 0)))}</p>}
      </section>
      {(ports.length > 0 || cities.length > 0) && (
        <section className={card}>
          <h2 className="mb-2 font-semibold">{r.portsCities}</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            {ports.map((p) => <Link key={p.id} href={`/${lang}/ports/${p.id}`} className="border border-line px-2 py-1 hover:border-brand">⚓ {cityName(p, lang)}</Link>)}
            {cities.map((p) => <span key={p.id} className="border border-line px-2 py-1">{cityName(p, lang)}</span>)}
          </div>
        </section>
      )}
    </>
  );
}
