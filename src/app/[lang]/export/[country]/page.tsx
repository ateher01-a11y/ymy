import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { lineLabel } from "@/components/site/cost-sheet";
import { ExportReadiness } from "@/components/export-readiness";
import { countryCodes } from "@/lib/countries";
import { dutyFor, extrasUS, territoryOf, type Duty } from "@/lib/duties";
import { getTariffData } from "@/lib/duties-server";
import { countriesWithTariff, defaultMode, exportLot, FEATURED, factoryPrice, MARKETS, marketOf, MODES, questionsFor, WAREHOUSE, type LotInput, type Mode } from "@/lib/export-market";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { costContext } from "@/lib/landed-cost-server";
import { countryName, formatMoney } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { pageMeta, prerendered } from "@/lib/seo";
import { tariffTerritories } from "@/lib/reference";
import { COLUMN_2 } from "@/lib/us-tariffs";

type Search = Record<string, string | string[] | undefined>;

const valid = (code: string) => /^[a-z]{2}$/.test(code) && countryCodes.includes(code.toUpperCase());
const titleFor = (t: Dictionary["bx"]["export"], code: string, lang: Locale) => {
  const to = (t.to as Record<string, string>)[code];
  return to ? t.title.replace("{to}", to) : t.titlePlain.replace("{name}", countryName(code, lang));
};

export async function generateMetadata({ params }: PageProps<"/[lang]/export/[country]">): Promise<Metadata> {
  const { lang, country } = await params;
  if (!hasLocale(lang) || !valid(country)) return {};
  const t = (await getDictionary(lang)).bx.export;
  return pageMeta({ lang, path: `/export/${country}`, title: titleFor(t, country.toUpperCase(), lang), description: t.intro });
}

/** The export pages of the sitemap (countries with a tariff) are prerendered in the main languages; others render on demand and are cached. */
export async function generateStaticParams({ params }: { params: { lang: string } }) {
  const known = prerendered(params.lang) ? countriesWithTariff(countryCodes, await tariffTerritories()) : [];
  return (known.length ? known : FEATURED.slice(0, 1)).map((c) => ({ country: c.toLowerCase() }));
}

/**
 * Export to a country: price on a warehouse there, the same backwards from the market price, readiness check, request.
 * The heading, the market's rules and the steps are static, outside any <Suspense>, so they are in <main> of the
 * first HTML response; only the calculator (the visitor's figures in the query, rates and the clock) streams in.
 */
export default async function ExportCountryPage({ params, searchParams }: PageProps<"/[lang]/export/[country]">) {
  const { lang, country } = await params;
  if (!hasLocale(lang) || !valid(country)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.bx.export;
  const dest = country.toUpperCase();
  const id = marketOf(dest);
  const market: { note: string; points: string[][] } = id ? t.markets[id] : t.generic;
  return (
    <div className="space-y-12">
      <header>
        <nav className="text-sm text-muted" aria-label="breadcrumbs"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / <Link href={`/${lang}/export`} className="hover:underline">{t.menu}</Link> / {countryName(dest, lang)}</nav>
        <h1 className="mt-3 text-[30px] leading-tight text-black">{titleFor(t, dest, lang)}</h1>
        <p className="mt-2 max-w-3xl text-muted">{t.intro}</p>
      </header>
      <Suspense fallback={<div className="h-[1200px]" />}>
        <Calculator lang={lang} dict={dict} dest={dest} searchParams={searchParams} />
      </Suspense>
      <section data-testid="exp-market">
        <h2 className="text-2xl text-navy">{t.marketTitle}</h2>
        <p className="mt-1 text-muted">{t.marketText}</p>
        <dl className="mt-4 divide-y divide-line border-y border-line">
          {market.points.map(([name, what, time]) => (
            <div key={name} className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[14rem_1fr_9rem]">
              <dt className="font-semibold text-navy">{name}</dt>
              <dd className={`text-sm ${id === "US" ? "" : "md:col-span-2"}`}>{what}</dd>
              {id === "US" && <dd className="text-sm text-muted md:text-end">{t.catTime}: {time ? t.monthsApprox.replace("{n}", time) : t.varies}</dd>}
            </div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-muted">{market.note} {id && <a href={MARKETS[id].source} rel="nofollow noopener" target="_blank" className="text-brand hover:underline">{t.sourceLink}</a>}</p>
      </section>
      <section>
        <h2 className="text-2xl text-navy">{t.stepsTitle}</h2>
        <ol className="mt-3 max-w-3xl list-decimal space-y-1 ps-5">{t.steps.map((x) => <li key={x}>{x}</li>)}</ol>
      </section>
    </div>
  );
}

/** Example shown until the visitor enters their own figures. */
const EXAMPLE = { goods: 40000, qty: 18, tons: 18, containers: 1, pallets: 20, freight: 4000, days: 30, haulage: 900, months: 2, setup: 5000, lots: 10, margin: 30, target: 0, ...WAREHOUSE };
const UNITS = ["t", "kg", "m2", "m3", "pcs"] as const;
type Unit = (typeof UNITS)[number];
/** US units shown next to the metric price: how many of them make one metric unit. */
const US_UNITS: Partial<Record<Unit, [string, number][]>> = { t: [["short ton", 1.10231], ["lb", 2204.62]], kg: [["lb", 2.20462]], m2: [["sq ft", 10.7639]], m3: [["cu ft", 35.3147]] };

function read(sp: Search, dest: string) {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  const num = (k: keyof typeof EXAMPLE, max: number, min = 0) => {
    const v = Number(s(k).replace(",", "."));
    return s(k) !== "" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : EXAMPLE[k];
  };
  const duty = Number(s("duty").replace(",", "."));
  return {
    goods: num("goods", 1e9, 1), qty: num("qty", 1e9, 0.001), tons: num("tons", 1e6), containers: Math.ceil(num("containers", 1000, 1)), pallets: num("pallets", 1e5),
    freight: num("freight", 1e8), days: num("days", 365), haulage: num("haulage", 1e6), months: num("months", 36), setup: num("setup", 1e8), lots: num("lots", 1e4, 1), margin: num("margin", 500), unload: num("unload", 1e5), palletIn: num("palletIn", 1e4), palletMonth: num("palletMonth", 1e4), moneyPct: num("moneyPct", 200), target: num("target", 1e9),
    unit: (UNITS as readonly string[]).includes(s("unit")) ? (s("unit") as Unit) : ("t" as Unit),
    origin: countryCodes.includes(s("origin")) && s("origin") !== dest ? s("origin") : dest === "TR" ? "CN" : "TR",
    mode: (MODES as readonly string[]).includes(s("mode")) ? (s("mode") as Mode) : defaultMode(dest),
    hs: "hs" in sp ? s("hs").replace(/\D/g, "").slice(0, 10) : "392190",
    duty: s("duty") !== "" && Number.isFinite(duty) ? Math.min(1000, Math.max(0, duty)) : null,
  };
}

/** The visitor's own base rate instead of the tariff's. The US country duty has a ceiling with it, so it is counted again. */
function withRate(d: Duty, pct: number, hs: string): Duty {
  const extras = (d.extras ?? []).filter((e) => e.kind !== "usLabour");
  if (d.importer === "US") extras.push(...extrasUS(d.exporter, hs, pct, null).filter((e) => e.kind === "usLabour"));
  return { ...d, dutyPct: pct, rate: undefined, range: undefined, specific: false, quotaPct: undefined, prefPct: undefined, fta: undefined, extras };
}

async function Calculator({ lang, dict, dest, searchParams }: { lang: Locale; dict: Dictionary; dest: string; searchParams: PageProps<"/[lang]/export/[country]">["searchParams"] }) {
  const t = dict.bx.export;
  await connection(); // the cost context reads the clock, which only a request may do
  const sp = await searchParams;
  const [rates, cc] = await Promise.all([getRates(), costContext()]);
  const v = read(sp, dest);
  const tariff = await getTariffData(territoryOf(dest), [v.hs]);
  const us = dest === "US";
  const id = marketOf(dest);
  const tariffUrl = id ? MARKETS[id].tariff : null;
  const term = v.mode === "SEA" ? "FOB" : "FCA";
  const column2 = us && COLUMN_2.includes(v.origin);
  const found = dutyFor(dest, v.origin, v.hs, tariff);
  const duty = v.duty != null ? withRate(found, v.duty, v.hs) : found;
  const input: LotInput = {
    dest, mode: v.mode, qty: v.qty, unit: v.unit, unload: v.unload, palletIn: v.palletIn, palletMonth: v.palletMonth, moneyPct: v.moneyPct,
    goods: v.goods, origin: v.origin, hs: v.hs, duty, tons: v.tons, containers: v.containers, pallets: v.pallets, freight: v.freight, freightDays: v.days,
    haulage: v.haulage, months: v.months, setup: v.setup, lots: v.lots, marginPct: v.margin,
  };
  const ctx = { rates, params: cc.params, bank: cc.bank, partners: cc.partners };
  const r = exportLot(input, ctx);
  const factory = v.target > 0 ? factoryPrice(input, v.target * v.qty, ctx) : null;

  const unit = dict.lot.units[v.unit];
  const m = (x: number) => formatMoney(x, "USD", lang);
  const per = (x: number) => m(x / v.qty);
  const n1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const n3 = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 });
  const fill = (s: string, a: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_x, k) => a[k] ?? "");
  const fob = v.goods / v.qty;
  const countries = countryCodes.filter((c) => c !== dest).map((c) => [c, countryName(c, lang)] as [string, string]).sort((a, b) => a[1].localeCompare(b[1], lang));
  const own = t.lines as Record<string, string>;
  const label = (l: (typeof r.lines)[number]) => (own[l.id] ? fill(own[l.id], Object.fromEntries(Object.entries(l.args ?? {}).map(([k, x]) => [k, typeof x === "number" ? n3.format(x) : x]))) : lineLabel(l, dict, m));
  const savings = r.sheet.lines.filter((l) => l.id === "import.pref" || l.id === "import.fta");
  const usUnits = (us ? US_UNITS[v.unit] ?? [] : []).map(([u, k]) => {
    const price = r.price.warehouse / v.qty / k;
    return `${new Intl.NumberFormat(lang, { style: "currency", currency: "USD", maximumFractionDigits: price < 10 ? 3 : 0 }).format(price)} / ${u}`;
  });
  const calc = `${countryName(v.origin, "ru")} → ${countryName(dest, "ru")}, HS ${v.hs || "—"}, ${term} ${m(v.goods)} (${v.qty} ${v.unit}); цена со склада ${m(r.price.warehouse)}, за единицу ${per(r.price.warehouse)}${v.target > 0 ? `; цена конкурента ${m(v.target)}, завод должен дать ${factory == null ? "не окупается" : per(factory)}` : ""}`;

  const cls = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm";
  const numField = (k: keyof typeof EXAMPLE, text: string, value: number, min = "0") => (
    <label className="flex flex-col justify-between text-sm">{text}<input name={k} type="number" min={min} step="any" defaultValue={value || ""} className={cls} /></label>
  );

  return (
    <>
      <section id="calc" className="space-y-6">
        <div>
          <h2 className="text-2xl text-navy">{t.calcTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.calcHint}</p>
        </div>
        <form action={`/${lang}/export/${dest.toLowerCase()}#result`} className="border border-line p-4" data-testid="exp-calc" key={JSON.stringify(v)}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col justify-between text-sm">{t.origin}<select name="origin" defaultValue={v.origin} className={cls}>{countries.map(([c, name]) => <option key={c} value={c}>{name}</option>)}</select></label>
            <label className="flex flex-col justify-between text-sm">{t.hs}<input name="hs" inputMode="numeric" maxLength={14} defaultValue={v.hs} className={cls} /></label>
            <label className="flex flex-col justify-between text-sm">{t.duty}<input name="duty" type="number" min="0" step="any" defaultValue={v.duty ?? ""} placeholder={found.dutyPct != null ? String(found.dutyPct) : ""} title={t.dutyHint} className={cls} /></label>
            {numField("goods", t.goods, v.goods, "1")}
            {numField("qty", t.qty, v.qty, "0.001")}
            <label className="flex flex-col justify-between text-sm">{t.unit}<select name="unit" defaultValue={v.unit} className={cls}>{UNITS.map((u) => <option key={u} value={u}>{dict.lot.units[u]}</option>)}</select></label>
            {numField("tons", t.tons, v.tons)}
            {numField("containers", t.containers, v.containers, "1")}
            {numField("pallets", t.pallets, v.pallets)}
            {numField("freight", t.freight, v.freight)}
            <label className="flex flex-col justify-between text-sm">{t.mode}<select name="mode" defaultValue={v.mode} className={cls}>{MODES.map((x) => <option key={x} value={x}>{t.modes[x]}</option>)}</select></label>
            {numField("days", t.days, v.days)}
            {numField("haulage", t.haulage, v.haulage)}
            {numField("months", t.months, v.months)}
            {numField("setup", t.setup, v.setup)}
            {numField("lots", t.lots, v.lots, "1")}
            {numField("margin", t.margin, v.margin)}
            <div>{numField("target", t.target, v.target)}</div>
            <div className="flex items-end"><button className="w-full bg-brand px-6 py-2.5 text-white" data-testid="exp-count">{t.count}</button></div>
          </div>
          <details className="mt-4 text-sm" open={!us || undefined}>
            <summary className="cursor-pointer text-brand">{t.rates}</summary>
            <p className="mt-2 text-muted">{us ? t.ratesUs : t.ratesOther}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {numField("unload", t.unload, v.unload)}
              {numField("palletIn", t.palletIn, v.palletIn)}
              {numField("palletMonth", t.palletMonth, v.palletMonth)}
              {numField("moneyPct", t.moneyPct, v.moneyPct)}
            </div>
          </details>
        </form>

        <div id="result" className="scroll-mt-24 space-y-6">
          <div className="border-s-4 border-brand ps-4">
            <p className="text-2xl text-black" data-testid="exp-price">{fill(t.result, { price: per(r.price.warehouse), unit })}</p>
            <p className="mt-1 text-sm text-muted">{fill(t.resultNote, { pct: n1.format(v.margin), fob: m(fob), unit, term })}{usUnits.length ? ` ${fill(t.usUnits, { list: usUnits.join(", ") })}` : ""}</p>
          </div>
          {r.sheet.sanctions !== "none" && (
            <p className={`px-3 py-2 text-sm ${r.sheet.sanctions === "embargo" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`} data-testid="exp-sanctions">{r.sheet.sanctions === "embargo" ? dict.costs.embargo : dict.costs.restricted}</p>
          )}
          {column2 && !r.dutyKnown && <p className="bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="exp-column2">{t.column2}</p>}
          {!r.dutyKnown && <p className="bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="exp-duty-unknown">{t.dutyUnknown}{tariffUrl && <> <a href={tariffUrl} rel="nofollow noopener" target="_blank" className="underline">{t.tariffLink}</a></>}</p>}
          {v.duty == null && r.dutyKnown && (
            <p className="text-sm text-muted" data-testid="exp-duty-basis">
              {duty.status === "union" ? t.dutyUnion : duty.asOf ? fill(t.dutyLive, { date: new Intl.DateTimeFormat(lang).format(new Date(duty.asOf)) }) : fill(t.dutyBasis, { year: String(duty.year ?? "—") })}{duty.range ? ` ${fill(t.dutyRange, { min: n1.format(duty.range[0]), max: n1.format(duty.range[1]) })}` : ""}{tariffUrl && duty.status !== "union" && <> <a href={tariffUrl} rel="nofollow noopener" target="_blank" className="text-brand hover:underline">{t.tariffLink}</a></>}
            </p>
          )}
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="space-y-6">
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="exp-levels">
                  <thead className="text-xs text-muted"><tr><th className="py-1 text-start font-normal">{t.where}</th><th className="ps-3 text-end font-normal">{t.cost}</th><th className="ps-3 text-end font-normal">{t.price}</th><th className="ps-3 text-end font-normal">{t.perUnit}</th></tr></thead>
                  <tbody>
                    {(["port", "delivered", "warehouse"] as const).map((k) => (
                      <tr key={k} className={`border-t border-line ${k === "warehouse" ? "font-semibold" : ""}`}><td className="py-2">{t.levels[k]}</td><td className="ps-3 text-end">{m(r[k])}</td><td className="ps-3 text-end">{m(r.price[k])}</td><td className="ps-3 text-end">{per(r.price[k])}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div data-testid="exp-reverse">
                <h3 className="text-lg text-navy">{t.reverseTitle}</h3>
                <p className="mt-1 text-sm">
                  {v.target <= 0 ? t.reverseEmpty : factory == null ? t.reverseNone
                    : fill(factory < v.goods ? t.reverseOk : t.reverseFine, { target: m(v.target), unit, term, fob: per(factory), pct: n1.format((Math.abs(v.goods - factory) / v.goods) * 100) })}
                </p>
              </div>
              {us && <p className="text-sm">{t.importerNote} <a href="https://www.akingump.com/en/insights/alerts/new-cbp-rule-redefines-us-importer-of-record-status-and-restricts-entry-by-foreign-importers" rel="nofollow noopener" target="_blank" className="text-brand hover:underline">{t.importerLink}</a></p>}
            </div>
            <div>
              <h3 className="text-lg text-navy">{t.linesTitle}</h3>
              <table className="mt-1 w-full text-sm" data-testid="exp-lines">
                <tbody>
                  <tr className="border-t border-line"><td className="py-1.5">{fill(t.goodsLine, { term })}</td><td className="text-end">{m(v.goods)}</td></tr>
                  {r.lines.filter((l) => l.amount !== 0).map((l) => (
                    <tr key={l.id} className="border-t border-line align-top" data-testid={`exp-line-${l.id}`}><td className="py-1.5 pe-3">{label(l)}</td><td className="whitespace-nowrap text-end">{l.amount == null ? dict.costs.toCheck : m(l.amount)}</td></tr>
                  ))}
                  <tr className="border-t-2 border-line font-semibold"><td className="py-1.5">{t.cost}</td><td className="text-end" data-testid="exp-cost">{m(r.warehouse)}</td></tr>
                </tbody>
              </table>
              {savings.map((l) => <p key={l.id} className="mt-2 text-sm text-emerald-800" data-testid={`exp-${l.id}`}>{lineLabel(l, dict, m)}{l.amount ? `: ${m(l.amount)}` : ""}</p>)}
              {duty.vatPct !== 0 && <p className="mt-2 text-sm text-muted" data-testid="exp-vat">{duty.vatPct == null ? t.vatUnknown : duty.status === "union" ? t.vatUnion : fill(t.vat, { pct: n1.format(duty.vatPct), sum: m(r.sheet.vat) })}</p>}
            </div>
          </div>
          <p className="text-xs text-muted">{t.note}{us ? ` ${t.noteUs}` : ""}</p>
        </div>
      </section>
      <section id="check">
        <h2 className="text-2xl text-navy">{t.checkTitle}</h2>
        <p className="mb-4 mt-1 text-muted">{t.checkText}</p>
        <ExportReadiness t={t} form={dict.content.form} lang={lang} ids={questionsFor(dest)} dest={dest} calc={calc} countries={countries} country={v.origin} />
      </section>
    </>
  );
}
