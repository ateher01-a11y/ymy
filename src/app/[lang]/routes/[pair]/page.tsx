import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { countryCodes } from "@/lib/countries";
import { db } from "@/lib/db";
import { openTrips } from "@/lib/trips";
import { unionOf, VAT } from "@/lib/duties";
import { searchFreight } from "@/lib/freight";
import { cityName } from "@/lib/geo";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { hubOf } from "@/lib/reference";
import { pageMeta } from "@/lib/seo";

function parse(pair: string) {
  const m = /^([a-z]{2})-([a-z]{2})$/.exec(pair);
  if (!m || m[1] === m[2]) return null;
  const [a, b] = [m[1].toUpperCase(), m[2].toUpperCase()];
  return countryCodes.includes(a) && countryCodes.includes(b) ? { a, b } : null;
}

export async function generateMetadata({ params }: PageProps<"/[lang]/routes/[pair]">): Promise<Metadata> {
  const { lang, pair } = await params;
  const p = parse(pair);
  if (!hasLocale(lang) || !p) return {};
  const r = (await getDictionary(lang)).bx.ref;
  const v = (s: string) => s.replace("{from}", countryName(p.a, lang)).replace("{to}", countryName(p.b, lang));
  return pageMeta({ lang, path: `/routes/${pair}`, title: v(r.routeTitle), description: v(r.routeIntro) });
}

export default function RoutePage(props: PageProps<"/[lang]/routes/[pair]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-200" />}>
      <RoutePageBody {...props} />
    </Suspense>
  );
}

async function RoutePageBody({ params }: PageProps<"/[lang]/routes/[pair]">) {
  const { lang, pair } = await params;
  const p = parse(pair);
  if (!hasLocale(lang) || !p) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  const v = (s: string) => s.replace("{from}", countryName(p.a, lang)).replace("{to}", countryName(p.b, lang));
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ href: "/countries", label: r.countriesTitle }, { href: `/countries/${p.a.toLowerCase()}`, label: countryName(p.a, lang) }, { label: v(r.routeShort) }]} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{v(r.routeTitle)}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{v(r.routeIntro)}</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-200" />}>
        <Body lang={lang} dict={dict} a={p.a} b={p.b} pair={pair} />
      </Suspense>
    </div>
  );
}

async function Body({ lang, dict, a, b, pair }: { lang: Locale; dict: Dictionary; a: string; b: string; pair: string }) {
  const r = dict.bx.ref;
  const from = hubOf(a, true), to = hubOf(b);
  const [trips, products, options] = await Promise.all([
    db.logisticsOffer.findMany({ where: { ...openTrips(), originCountry: a, destCountry: b, carrier: { blocked: false } }, include: { carrier: { select: { name: true } } }, orderBy: { price: "asc" }, take: 10 }),
    db.product.count({ where: { published: true, originCountry: a } }),
    from && to ? searchFreight({ from, to, tonnes: 20, m3: 33, kind: "container" }).catch(() => []) : Promise.resolve([]),
  ]);
  const union = unionOf(a, b);
  const modes: Record<string, string> = { ...dict.bx.track.modes, MULTIMODAL: dict.bx.ft.multimodal };
  const card = "border border-line bg-white p-5";
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Link href={`/${lang}/catalog?origin=${a}`} className={`${card} hover:border-brand`}><div className="text-xs text-muted">{r.productsFrom.replace("{from}", countryName(a, lang))}</div><div className="text-2xl font-bold">{formatNumber(products, lang)}</div></Link>
        <div className={card}><div className="text-xs text-muted">{r.customs}</div><div className="text-sm font-medium">{union ? r.unionFree.replace("{u}", union) : r.dutyApplies}</div><div className="text-xs text-muted">{r.vat} {VAT[b] != null ? `${formatNumber(VAT[b], lang)}%` : "—"}</div></div>
        <div className={card}><div className="text-xs text-muted">{r.tripsLane}</div><div className="text-2xl font-bold">{trips.length}</div></div>
      </div>
      {options.length > 0 && from && to && (
        <section className={card} data-testid="route-quotes">
          <h2 className="mb-1 font-semibold">{r.refQuote.replace("{from}", cityName(from, lang)).replace("{to}", cityName(to, lang))}</h2>
          <p className="mb-2 text-xs text-muted">{r.refQuoteHint}</p>
          <table className="w-full text-sm">
            <tbody>{options.slice(0, 5).map((o) => (
              <tr key={o.id} className="border-t border-line">
                <td className="py-1.5">{o.legs.map((l) => modes[l.mode] ?? l.mode).join(" + ")}</td>
                <td className="text-muted">{o.carrier}</td>
                <td className="text-end">{o.days} {dict.bx.sched.days}</td>
                <td className="text-end font-medium">{formatMoney(o.usd, "USD", lang)}</td>
              </tr>
            ))}</tbody>
          </table>
          <Link href={`/${lang}/freight?from=${from.id}&to=${to.id}`} className="mt-2 inline-block text-brand hover:underline">{r.openSearch} →</Link>
        </section>
      )}
      <section className={card}>
        <h2 className="mb-2 font-semibold">{r.trips}</h2>
        {trips.length === 0 ? <p className="text-sm text-muted">{r.noTrips}</p> : (
          <ul className="text-sm">{trips.map((o) => (
            <li key={o.id} className="flex flex-wrap justify-between gap-2 border-b border-line py-1.5">
              <Link href={`/${lang}/logistics/${o.id}`} className="hover:text-brand">{o.origin} → {o.destination} · {modes[o.mode] ?? o.mode}</Link>
              <span className="text-muted">{o.carrier.name} · {o.transitDays} {dict.bx.sched.days} · {formatMoney(o.price, o.currency, lang)} / {o.capacityUnit}</span>
            </li>
          ))}</ul>
        )}
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <Link href={`/${lang}/freight/tenders/new`} className="bg-brand px-4 py-2 text-white">{dict.bx.ft.create}</Link>
          <Link href={`/${lang}/schedules?from=${a}&to=${b}`} className="border border-brand px-4 py-2 text-brand">{dict.bx.sched.title}</Link>
          <Link href={`/${lang}/routes/${pair.split("-").reverse().join("-")}`} className="px-2 py-2 text-brand hover:underline">{r.reverse}</Link>
        </div>
      </section>
    </>
  );
}
