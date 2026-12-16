import Link from "next/link";
import { CITIES, cityName, originCity, type City } from "@/lib/geo";
import { countryName, formatMoney } from "@/lib/money";
import { flag } from "@/components/site/blocks";
import { getDestination, landedEstimate, unitKg, type CalcLeg, type Estimate } from "@/lib/delivery";
import { getRateCard } from "@/lib/rate-card";
import { setDestination } from "@/app/actions/destination";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import type { Dictionary, Locale } from "@/lib/i18n";

/** Cities and ports grouped by country, countries in alphabetical order of the page language. */
export function CityOptions({ lang }: { lang: Locale }) {
  const byCountry = new Map<string, City[]>();
  for (const c of CITIES) byCountry.set(c.country, [...(byCountry.get(c.country) ?? []), c]);
  const groups = [...byCountry.entries()]
    .map(([code, list]) => ({ code, name: countryName(code, lang), list: [...list].sort((a, b) => cityName(a, lang).localeCompare(cityName(b, lang), lang)) }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  return (
    <>
      {groups.map((g) => (
        <optgroup key={g.code} label={g.name}>
          {g.list.map((c) => <option key={c.id} value={c.id}>{cityName(c, lang)}{c.port ? " ⚓" : ""}</option>)}
        </optgroup>
      ))}
    </>
  );
}

/** "Your region" in the header: the saved delivery city, changed with one select. */
export async function RegionPicker({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const s = dict.site;
  const to = await getDestination();
  return (
    <form action={setDestination} className="flex items-center gap-1.5 py-1.5 text-[12px]" data-testid="region-picker">
      <input type="hidden" name="lang" value={lang} />
      <label htmlFor="region-city">{s.region}:</label>
      <AutoSubmitSelect id="region-city" name="city" defaultValue={to?.id ?? ""} className="max-w-[170px] cursor-pointer border-0 border-b border-dashed border-white bg-transparent py-0.5 text-[12px] text-white outline-none [&>*]:text-slate-800">
        <option value="">{s.worldwide}</option>
        <CityOptions lang={lang} />
      </AutoSubmitSelect>
      <noscript><button className="underline">OK</button></noscript>
    </form>
  );
}

type Priced = Parameters<typeof landedEstimate>[0];

/** Where the goods ship from: the supplier's city when it is in the country of origin, else the country's main hub. */
export function shipFromCity(p: { originCountry: string; company?: { city?: string | null; country?: string } | null }) {
  return originCity(p.originCountry, p.company?.country === p.originCountry ? p.company?.city : null);
}

/** "Ships from: 🇩🇪 Germany, Hamburg" — always shown under the price, with or without a delivery city. */
export function ShipFrom({ p, lang, dict, className = "" }: { p: { originCountry: string; company?: { city?: string | null; country?: string } | null }; lang: Locale; dict: Dictionary; className?: string }) {
  const c = shipFromCity(p);
  const city = c && c.country === p.originCountry ? cityName(c, lang) : p.company?.country === p.originCountry ? p.company?.city : null;
  return (
    <div className={`text-xs text-slate-600 ${className}`} data-testid="ship-from">
      {dict.site.card.shipsFrom}: <span className="font-medium text-slate-800">{flag(p.originCountry)} {countryName(p.originCountry, lang)}{city ? `, ${city}` : ""}</span>
    </div>
  );
}

export function modeLabel(e: Estimate, dict: Dictionary) {
  return dict.site.landed.modes[e.mode];
}

/** One line on a product tile: price with delivery to the buyer's city and the transit time. */
export async function LandedLine({ p, price, lang, dict, to }: { p: Priced; price: number; lang: Locale; dict: Dictionary; to?: string | null }) {
  const l = dict.site.landed;
  const dest = await getDestination(to);
  if (!dest) return null;
  const e = await landedEstimate(p, to);
  if (!e) return <div className="mt-1 text-xs text-muted" data-testid="landed-none">{l.onRequest.replace("{city}", cityName(dest, lang))}</div>;
  return (
    <div className="mt-1.5 border-t border-dashed border-line pt-1.5 text-xs" data-testid="landed">
      <div className="text-muted">{l.withDelivery.replace("{city}", cityName(e.city, lang))}</div>
      <div>
        <b className="text-[15px] text-emerald-700">{formatMoney(price + e.perUnit, p.currency, lang)}</b> <span className="text-muted">/ {p.unit}</span>
        <span className="ms-1.5 text-muted">· {l.days.replace("{n}", String(e.days))}</span>
      </div>
    </div>
  );
}

/** Buy box block of the product page: producer price, delivery to the buyer's city, landed price and transit time. */
export async function LandedBox({ p, price, incoterm, moq, lang, dict }: { p: Priced; price: number; incoterm: string; moq: number; lang: Locale; dict: Dictionary }) {
  const l = dict.site.landed;
  const dest = await getDestination();
  const e = dest ? await landedEstimate(p) : null;
  const from = shipFromCity(p);
  const kg = unitKg(p.unit, p.unitWeightKg);
  const tonnes = kg ? Math.max(0.01, Math.round((kg * moq) / 10) / 100) : 1;
  const compare = from ? `/${lang}/freight?from=${from.id}${dest ? `&to=${dest.id}` : ""}&w=${tonnes}` : null;
  return (
    <div className="border border-emerald-600/40 bg-emerald-50/50 px-4 py-3 text-sm" data-testid="landed-box">
      <form action={setDestination} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="lang" value={lang} />
        <span className="font-medium">🚚 {l.deliverTo}</span>
        <AutoSubmitSelect name="city" defaultValue={dest?.id ?? ""} aria-label={l.deliverTo} className="border border-blue-300 bg-white px-2 py-1" data-testid="landed-city">
          <option value="">{l.chooseCity}</option>
          <CityOptions lang={lang} />
        </AutoSubmitSelect>
        <noscript><button className="underline">OK</button></noscript>
      </form>
      <ShipFrom p={p} lang={lang} dict={dict} className="mt-2" />
      {!dest && <p className="mt-2 text-xs text-muted">{l.chooseHint}</p>}
      {dest && !e && <p className="mt-2 text-xs text-muted">{l.onRequest.replace("{city}", cityName(dest, lang))}</p>}
      {e && (
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          <dt className="text-muted">{l.atProducer} ({incoterm})</dt><dd className="text-end">{formatMoney(price, p.currency, lang)} / {p.unit}</dd>
          <dt className="text-muted">{l.delivery} · {modeLabel(e, dict)} · {l.km.replace("{n}", String(e.distance))}</dt><dd className="text-end">+ {formatMoney(e.perUnit, p.currency, lang)}</dd>
          <dt className="font-medium">{l.withDelivery.replace("{city}", cityName(e.city, lang))}</dt>
          <dd className="text-end text-lg font-bold text-emerald-700" data-testid="landed-price">{formatMoney(price + e.perUnit, p.currency, lang)} / {p.unit}</dd>
          <dt className="text-muted">{l.transit}</dt><dd className="text-end" data-testid="landed-days">{l.days.replace("{n}", String(e.days))}</dd>
          <dd className="col-span-2 mt-1 text-xs text-muted">{e.source === "carrier" ? l.byCarrier.replace("{name}", e.carrier ?? "") : l.byTariff}</dd>
        </dl>
      )}
      {e && <CalcBreakdown e={e} unit={p.unit} lang={lang} dict={dict} />}
      {compare && <Link href={compare} className="mt-2 inline-block text-sm font-medium text-brand hover:underline" data-testid="compare-delivery">{dict.freight.compare} →</Link>}
    </div>
  );
}

const fmtN = (v: number, lang: Locale, max = 2) => new Intl.NumberFormat(lang, { maximumFractionDigits: max }).format(v);
const rub = (v: number, lang: Locale) => formatMoney(Math.round(v), "RUB", lang);

/** "Moscow → Kazan · 1 030 km · road · 4.5 ₽/t·km × 20 t × 1 030 km + fixed + transshipment = …" */
export function legText(leg: CalcLeg, lang: Locale, dict: Dictionary) {
  const c = dict.site.landed.calc;
  const head = `${cityName(leg.from, lang)} → ${cityName(leg.to, lang)} · ${dict.site.landed.km.replace("{n}", fmtN(leg.km, lang, 0))} · ${dict.site.landed.modes[leg.mode]}`;
  const tpl = leg.basis === "offer" ? c.offer.replace("{name}", leg.carrier ?? "") : leg.basis === "container" ? c.byContainer : leg.basis === "volume" ? c.byVolume : c.byWeight;
  const body = tpl.replace("{rate}", fmtN(leg.rate, lang)).replace("{n}", fmtN(leg.chargeable, lang, 3)).replace("{km}", fmtN(leg.km, lang, 0));
  const extra = [leg.fixedRub > 0 ? `${c.fixed} ${rub(leg.fixedRub, lang)}` : "", leg.handlingRub > 0 ? `${c.handling} ${rub(leg.handlingRub, lang)}` : ""].filter(Boolean).join(" + ");
  return { head, body: extra ? `${body} + ${extra}` : body, total: rub(leg.rub, lang) };
}

/** How the delivery was counted: the lot, each leg with its rate, the total and the share of one unit. */
export async function CalcBreakdown({ e, unit, lang, dict }: { e: Estimate; unit: string; lang: Locale; dict: Dictionary }) {
  const c = dict.site.landed.calc;
  const { scenario } = await getRateCard();
  const lot = c.lot.replace("{qty}", fmtN(e.lot.qty, lang, 3)).replace("{unit}", unit).replace("{t}", fmtN(e.lot.tons, lang, 3)) + (e.lot.m3 ? c.lotM3.replace("{n}", fmtN(e.lot.m3, lang, 2)) : "");
  return (
    <details className="mt-3 border-t border-dashed border-emerald-600/40 pt-2 text-xs" data-testid="calc-breakdown" open>
      <summary className="cursor-pointer font-medium text-emerald-800">{c.how}</summary>
      <p className="mt-1.5 text-muted">{lot}</p>
      <ol className="mt-1.5 space-y-1.5">
        {e.legs.map((leg, i) => {
          const x = legText(leg, lang, dict);
          return (
            <li key={i} data-testid="calc-leg">
              <div className="font-medium">{x.head}</div>
              <div className="flex justify-between gap-3 text-muted"><span>{x.body}</span><span className="whitespace-nowrap text-slate-800">= {x.total}</span></div>
            </li>
          );
        })}
      </ol>
      <div className="mt-1.5 flex justify-between border-t border-line pt-1.5 font-medium"><span>{c.total}</span><span>{rub(e.lot.rub, lang)}</span></div>
      <div className="flex justify-between text-muted"><span>{c.perUnit.replace("{unit}", unit)}</span><span>{rub(e.lot.rub / e.lot.qty, lang)} ≈ {formatMoney(e.perUnit, e.currency, lang)}</span></div>
      <p className="mt-1.5 text-[11px] text-amber-700">{c.testNote}{scenario !== "normal" ? ` · ${c.scenario.replace("{name}", (dict.admin.rates.scenarios as Record<string, string>)[scenario] ?? scenario)}` : ""}</p>
    </details>
  );
}

type CalcRow = { id: string; slug: string; name: string; unit: string; currency: string; price: number; e: Estimate | null | undefined };

/** Catalog "show calculation" table: why each product stands where it does in the list. */
export async function CalcTable({ rows, offset, city, lang, dict }: { rows: CalcRow[]; offset: number; city: City; lang: Locale; dict: Dictionary }) {
  const c = dict.site.landed.calc;
  const { scenario } = await getRateCard();
  return (
    <div className="mb-8 overflow-x-auto border border-line" data-testid="calc-table">
      <div className="flex flex-wrap items-baseline justify-between gap-2 bg-tile-light/60 px-3 py-2 text-sm">
        <b>{c.tableTitle.replace("{city}", cityName(city, lang))}</b>
        <span className="text-xs text-amber-700">{c.testNote} · {c.scenario.replace("{name}", (dict.admin.rates.scenarios as Record<string, string>)[scenario] ?? scenario)}</span>
      </div>
      <table className="w-full text-xs">
        <thead className="bg-slate-50 text-muted">
          <tr>{[c.colRank, c.colProduct, c.colFrom, c.colKm, c.colRoute, c.colRate, c.colLot, c.colDelivery, c.colPrice, c.colLanded, c.colDays].map((h) => <th key={h} className="px-2 py-1.5 text-start font-normal">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const e = r.e;
            const main = e?.legs.reduce((m, l) => (l.km > m.km ? l : m));
            return (
              <tr key={r.id} className="border-t border-line align-top" data-testid="calc-row">
                <td className="px-2 py-1.5">{offset + i + 1}</td>
                <td className="max-w-[220px] px-2 py-1.5"><Link href={`/${lang}/products/${r.slug}`} className="text-brand hover:underline">{r.name}</Link></td>
                {e && main ? (
                  <>
                    <td className="px-2 py-1.5">{cityName(e.from, lang)}</td>
                    <td className="px-2 py-1.5 text-end">{fmtN(e.distance, lang, 0)}</td>
                    <td className="px-2 py-1.5">{e.legs.map((l) => dict.site.landed.modes[l.mode]).join(" → ")}{e.carrier ? ` (${e.carrier})` : ""}</td>
                    <td className="px-2 py-1.5">{main.basis === "offer" ? c.offerShort : `${fmtN(main.rate, lang)} ${main.basis === "container" ? c.unitTeu : main.basis === "volume" ? c.unitM3 : c.unitT}`}</td>
                    <td className="px-2 py-1.5">{c.tons.replace("{n}", fmtN(e.lot.tons, lang, 2))}{e.lot.m3 ? ` / ${fmtN(e.lot.m3, lang, 1)} m³` : ""}</td>
                    <td className="px-2 py-1.5 text-end">{formatMoney(e.perUnit, r.currency, lang)}</td>
                    <td className="px-2 py-1.5 text-end">{formatMoney(r.price, r.currency, lang)}</td>
                    <td className="px-2 py-1.5 text-end font-semibold text-emerald-700">{formatMoney(r.price + e.perUnit, r.currency, lang)} / {r.unit}</td>
                    <td className="px-2 py-1.5 text-end">{e.days}</td>
                  </>
                ) : (
                  <td colSpan={9} className="px-2 py-1.5 text-muted">{c.noCalc}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
