import Link from "next/link";
import { cityName, originCity, type City } from "@/lib/geo";
import { countryName, formatMoney } from "@/lib/money";
import { CityList } from "@/components/site/city-list";
import { cityLabel } from "@/lib/city-groups";
import { flag } from "@/components/site/blocks";
import { deliveryContext, getDestination, landedEstimate, unitKg, type CalcLeg, type Estimate } from "@/lib/delivery";
import { costContext, productSheet } from "@/lib/landed-cost-server";
import { CostSheetView } from "@/components/site/cost-sheet";
import { isDutyLine, type Sheet } from "@/lib/landed-cost";
import { getRateCard } from "@/lib/rate-card";
import { SAFE_DEAL_LIVE } from "@/config/payments";
import { setDestination } from "@/app/actions/destination";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import type { Dictionary, Locale } from "@/lib/i18n";
import { InDisplay, PairRate } from "@/components/site/fx";
import { Suspense } from "react";
import { getDuty } from "@/lib/duties-server";
import { dutyPctTotal, taxesOn, type Duty } from "@/lib/duties";
import { rateText } from "@/lib/tariff-rate";
import { QTY_UNITS, lotFor, supplyFor, type Lot, type Supply, type Want } from "@/lib/lot";

/** Options of a city picker: the chosen city now, the full list when the browser is idle (see city-list.tsx). */
export function CityOptions({ lang, selected = null }: { lang: Locale; selected?: City | null }) {
  return <CityList lang={lang} selected={selected && { id: selected.id, label: cityLabel(selected, lang) }} />;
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
        <CityOptions lang={lang} selected={to} />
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
export async function LandedLine({ p, price, incoterm, lang, dict, to }: { p: Priced & Parameters<typeof supplyFor>[0]; price: number; incoterm?: string; lang: Locale; dict: Dictionary; to?: string | null }) {
  const l = dict.site.landed;
  const dest = await getDestination(to);
  if (!dest) return null;
  const e = await landedEstimate(p, to);
  if (!e) return <div className="mt-1 text-xs text-muted" data-testid="landed-none">{l.onRequest.replace("{city}", cityName(dest, lang))}</div>;
  const duty = await getDuty(dest.country, p.originCountry, p.hsCode);
  const ctx = await deliveryContext(to);
  // The full cost of the minimum lot on the price's Incoterms: freight, insurance, customs, bank, documents.
  const sheet = ctx ? productSheet(p, { goods: price * e.lot.qty, incoterm: incoterm ?? "EXW", e, duty, rates: ctx.rates, cc: await costContext(), supply: supplyFor(p, e.lot.qty) }) : null;
  const unitTotal = sheet ? sheet.total / e.lot.qty : price + e.perUnit;
  return (
    <div className="mt-1.5 border-t border-dashed border-line pt-1.5 text-xs" data-testid="landed">
      <div className="text-muted">{l.withDelivery.replace("{city}", cityName(e.city, lang))}</div>
      <div>
        <b className="text-[15px] text-emerald-700">{formatMoney(unitTotal, p.currency, lang)}</b> <span className="text-muted">/ {unitLabel(p.unit, dict)}</span>
        <span className="ms-1.5 text-muted">· {l.days.replace("{n}", String(e.days))}</span>
      </div>
      {sheet && <div className="text-[11px] text-muted" data-testid="landed-allin">{dict.costs.allIn.replace("{term}", sheet.incoterm)}</div>}
      <InDisplay amount={unitTotal} currency={p.currency} lang={lang} dict={dict} />
      <DutyShort duty={duty} lang={lang} dict={dict} />
    </div>
  );
}

/** Tile line: "Import duty 5% · VAT 22%" for the buyer's country. */
export function DutyShort({ duty, lang, dict }: { duty: Duty; lang: Locale; dict: Dictionary }) {
  const x = dict.duty;
  if (duty.status === "domestic") return null;
  const pct = (v: number) => `${fmtN(v, lang)}%`;
  const d = duty.status === "union" ? x.unionShort.replace("{u}", x.unions[duty.union as keyof typeof x.unions] ?? duty.union ?? "") : duty.dutyPct != null ? x.dutyShort.replace("{p}", pct(dutyPctTotal(duty)!)) : x.dutyUnknown;
  return <div className="text-[11px] text-slate-600" data-testid="duty-short">{d}{duty.vatPct != null ? ` · ${x.vatShort.replace("{p}", pct(duty.vatPct))}` : ""}</div>;
}

/** Duty and import VAT rows on a value (goods + delivery) in the product's currency. */
export function DutyRows({ duty, value, goods, sheet, currency, lang, dict, big = false }: { duty: Duty; value: number; goods?: number; sheet?: Sheet | null; currency: string; lang: Locale; dict: Dictionary; big?: boolean }) {
  const x = dict.duty;
  if (duty.status === "domestic") return <div className="text-muted" data-testid="duty-domestic">{x.domestic}</div>;
  // The sheet counts amounts per tonne or piece too: its numbers win over percent of the value.
  const t = sheet ? { duty: dutyInSheet(sheet), vat: sheet.vat } : taxesOn(value, duty, goods);
  const country = countryName(duty.importer, lang);
  const row = "flex justify-between gap-2";
  const pct = (v: number) => `${fmtN(v, lang)}%`;
  const label = duty.status === "union"
    ? x.union.replace("{u}", x.unions[duty.union as keyof typeof x.unions] ?? duty.union ?? "")
    : duty.status === "ok"
      ? (duty.asOf ? x.rateOn.replace("{date}", duty.asOf) : x.rate.replace("{year}", String(duty.year ?? ""))).replace("{p}", duty.range ? `${pct(duty.dutyPct!)} (${pct(duty.range[0])}–${pct(duty.range[1])})` : duty.rate ? rateText(duty.rate) : pct(duty.dutyPct!))
      : duty.status === "pending" ? x.pending : duty.status === "nohs" ? x.noHs : x.noData;
  return (
    <div data-testid="duty-rows">
      <div className={row} data-testid="duty-row">
        <span className="text-muted">{x.duty.replace("{country}", country)} · {label}{duty.specific ? ` · ${x.specific}` : ""}</span>
        <span>{duty.dutyPct != null ? formatMoney(t.duty, currency, lang) : "—"}</span>
      </div>
      {(duty.extras ?? []).map((e) => (
        <div key={e.kind} className={e.counted ? "text-amber-800" : "text-muted"} data-testid={`duty-extra-${e.kind}`}>
          {(e.counted ? x.extraIn : x.extraMaybe).replace("{name}", x.extras[e.kind]).replace("{p}", e.rate ? rateText(e.rate) : e.range ?? "")}
        </div>
      ))}
      {duty.banned && <div className="font-semibold text-red-700" data-testid="duty-ban">{x.banned}</div>}
      {duty.quotaPct != null && <div className="text-emerald-800" data-testid="duty-quota">{x.quota.replace("{p}", pct(duty.quotaPct))}</div>}
      {duty.prefPct != null ? <div className="text-emerald-800" data-testid="duty-pref">{x.pref.replace("{p}", pct(duty.prefPct))}</div> : duty.fta ? <div className="text-emerald-800">{x.fta}</div> : null}
      <div className={`${row} font-semibold`}><span>{x.totalWithDuty}</span><b className={`${big ? "text-lg" : "text-[15px]"} text-emerald-800`} data-testid="duty-total">{formatMoney(value + t.duty, currency, lang)}</b></div>
      {duty.vatPct != null && (
        <div className={row} data-testid="vat-row"><span className="text-muted">{x.vat.replace("{p}", pct(duty.vatPct))}</span><span className="text-muted">{formatMoney(t.vat, currency, lang)}</span></div>
      )}
    </div>
  );
}

/** Duties counted in a cost sheet, for the whole lot. */
function dutyInSheet(s: Sheet, payer?: "buyer") {
  return s.lines.filter((l) => isDutyLine(l.id) && !l.optional && !l.info && (!payer || l.payer === payer)).reduce((a, l) => a + (l.amount ?? 0), 0);
}

/** Buy box block of the product page: producer price, delivery to the buyer's city, landed price and transit time. */
export async function LandedBox({ p, price, incoterm, moq, lang, dict, want, self, pay, insp = false }: { p: Priced & Parameters<typeof lotFor>[0]; price: number; incoterm: string; moq: number; lang: Locale; dict: Dictionary; want?: Want | null; self?: string; pay?: string | null; insp?: boolean }) {
  const l = dict.site.landed;
  const dest = await getDestination();
  const lot = want ? lotFor(p, want) : null;
  const e = dest ? await landedEstimate(p, undefined, lot?.qty) : null;
  const duty = dest ? await getDuty(dest.country, p.originCountry, p.hsCode) : null;
  const ctx = e ? await deliveryContext() : null;
  const payment = pay && PAY_METHODS.includes(pay) ? pay : PAY_METHODS[0];
  const sheet = e && ctx ? productSheet(p, { goods: lot ? lot.goods : price * e.lot.qty, incoterm: lot?.incoterm ?? incoterm, e, duty, rates: ctx.rates, cc: await costContext(), supply: lot?.supply ?? supplyFor(p, e.lot.qty), payment, inspection: insp }) : null;
  const from = shipFromCity(p);
  const kg = unitKg(p.unit, p.unitWeightKg);
  const tonnes = kg ? Math.max(0.01, Math.round((kg * (lot?.qty ?? moq)) / 10) / 100) : 1;
  const compare = from ? `/${lang}/freight?from=${from.id}${dest ? `&to=${dest.id}` : ""}&w=${tonnes}` : null;
  return (
    <div className="border border-emerald-600/40 bg-emerald-50/50 px-4 py-3 text-sm" data-testid="landed-box">
      {/* One form for the city, the quantity and the terms: changing any of them keeps the others. */}
      <form action={setDestination}>
        <input type="hidden" name="lang" value={lang} />
        {self && <input type="hidden" name="self" value={self} />}
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">🚚 {l.deliverTo}</span>
          <AutoSubmitSelect key={dest?.id ?? ""} name="city" defaultValue={dest?.id ?? ""} aria-label={l.deliverTo} className="border border-blue-300 bg-white px-2 py-1" data-testid="landed-city">
            <option value="">{l.chooseCity}</option>
            <CityOptions lang={lang} selected={dest} />
          </AutoSubmitSelect>
          <noscript><button className="underline">OK</button></noscript>
        </div>
        {self && (
          <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="lot-form">
            <span className="font-medium">{dict.lot.qty}</span>
            <QtyFields want={want ?? null} unit={p.unit} dict={dict} />
            <select name="pay" defaultValue={payment} aria-label={dict.costs.payment} className="border border-blue-300 bg-white px-2 py-1" data-testid="sheet-pay">
              {PAY_METHODS.map((m) => <option key={m} value={m}>{dict.costs.payMethods[m as keyof typeof dict.costs.payMethods]}</option>)}
            </select>
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="insp" value="1" defaultChecked={insp} className="accent-[#364F9D]" data-testid="sheet-insp" /> {dict.costs.withInspection}</label>
            <button className="border border-brand px-3 py-1 text-brand hover:bg-brand hover:text-white">{dict.lot.recalc}</button>
          </div>
        )}
      </form>
      <ShipFrom p={p} lang={lang} dict={dict} className="mt-2" />
      {want && !lot && <p className="mt-2 text-xs text-amber-700" data-testid="lot-noconv">{dict.lot.noConvert.replace("{unit}", unitLabel(want.unit === "auto" ? p.unit : want.unit, dict))}</p>}
      {lot && <LotLine p={p} lot={lot} e={e} duty={duty} sheet={sheet} lang={lang} dict={dict} big />}
      {!dest && <p className="mt-2 text-xs text-muted">{l.chooseHint}</p>}
      {dest && !e && <p className="mt-2 text-xs text-muted">{l.onRequest.replace("{city}", cityName(dest, lang))}</p>}
      {e && !lot && (
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          <dt className="text-muted">{l.atProducer} ({incoterm})</dt><dd className="text-end">{formatMoney(price, p.currency, lang)} / {unitLabel(p.unit, dict)}</dd>
          <dt className="text-muted">{l.delivery} · {modeLabel(e, dict)} · {l.km.replace("{n}", String(e.distance))}</dt><dd className="text-end">+ {formatMoney(e.perUnit, p.currency, lang)}</dd>
          <dt className="font-medium">{l.withDelivery.replace("{city}", cityName(e.city, lang))}</dt>
          <dd className="text-end text-lg font-bold text-emerald-700" data-testid="landed-price">{formatMoney(price + e.perUnit, p.currency, lang)} / {unitLabel(p.unit, dict)}</dd>
          <dd className="col-span-2 -mt-1 text-end text-xs"><InDisplay amount={price + e.perUnit} currency={p.currency} lang={lang} dict={dict} /></dd>
          {duty && <dd className="col-span-2 text-xs"><DutyRows duty={duty} value={price + e.perUnit} goods={price} currency={p.currency} lang={lang} dict={dict} /></dd>}
          <dt className="text-muted">{l.transit}</dt><dd className="text-end" data-testid="landed-days">{l.days.replace("{n}", String(e.days))}</dd>
          <dd className="col-span-2 mt-1 text-xs text-muted">{e.source === "carrier" ? l.byCarrier.replace("{name}", e.carrier ?? "") : l.byTariff}</dd>
        </dl>
      )}
      {duty && duty.status !== "domestic" && e && <p className="mt-2 text-[11px] leading-4 text-muted" data-testid="duty-note">{dict.duty.note}</p>}
      <PairRate currency={p.currency} lang={lang} dict={dict} />
      {sheet && e && <CostSheetView s={sheet} place={["CPT", "CIP", "CFR", "CIF", "DAP", "DPU", "DDP"].includes(sheet.incoterm) ? cityName(e.city, lang) : from && cityName(from, lang)} qty={e.lot.qty} unit={unitLabel(p.unit, dict)} lang={lang} dict={dict} open />}
      {e && <CalcBreakdown e={e} unit={p.unit} lang={lang} dict={dict} />}
      {compare && <Link href={compare} className="mt-2 inline-block text-sm font-medium text-brand hover:underline" data-testid="compare-delivery">{dict.freight.compare} →</Link>}
    </div>
  );
}

/** Payment methods the buyer can price on the product page. */
const PAY_METHODS = [...(SAFE_DEAL_LIVE ? ["SAFE_DEAL"] : []), "BANK_TRANSFER", "LC", "COLLECTION", "DEFERRED"];

const fmtN = (v: number, lang: Locale, max = 2) => new Intl.NumberFormat(lang, { maximumFractionDigits: max }).format(v);
const rub = (v: number, lang: Locale) => formatMoney(Math.round(v), "RUB", lang);

/** "Moscow → Kazan · 1 030 km · road · 4.5 ₽/t·km × 20 t × 1 030 km + fixed + transshipment = …" */
export function legText(leg: CalcLeg, lang: Locale, dict: Dictionary) {
  const c = dict.site.landed.calc;
  const head = `${cityName(leg.from, lang)} → ${cityName(leg.to, lang)} · ${dict.site.landed.km.replace("{n}", fmtN(leg.km, lang, 0))} · ${dict.site.landed.modes[leg.mode]}`;
  const tpl = leg.basis === "offer" ? c.offer.replace("{name}", leg.carrier ?? "") : leg.basis === "container" ? c.byContainer : leg.basis === "volume" ? c.byVolume : c.byWeight;
  const body = tpl.replace("{rate}", fmtN(leg.rate, lang)).replace("{n}", fmtN(leg.chargeable, lang, 3)).replace("{km}", fmtN(leg.km, lang, 0)) + (leg.bulk ? ` (${c.bulk})` : "");
  const extra = [leg.fixedRub > 0 ? `${c.fixed} ${rub(leg.fixedRub, lang)}` : "", leg.handlingRub > 0 ? `${c.handling} ${rub(leg.handlingRub, lang)}` : ""].filter(Boolean).join(" + ");
  return { head, body: extra ? `${body} + ${extra}` : body, total: rub(leg.rub, lang) };
}

/** How the delivery was counted: the lot, each leg with its rate, the total and the share of one unit. */
export async function CalcBreakdown({ e, unit, lang, dict }: { e: Estimate; unit: string; lang: Locale; dict: Dictionary }) {
  const c = dict.site.landed.calc;
  const { scenario } = await getRateCard();
  const lot = (e.lot.asked ? c.lotAsked : c.lot).replace("{qty}", fmtN(e.lot.qty, lang, 3)).replace("{unit}", unit).replace("{t}", fmtN(e.lot.tons, lang, 3)) + (e.lot.m3 ? c.lotM3.replace("{n}", fmtN(e.lot.m3, lang, 2)) : "");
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

export function unitLabel(u: string, dict: Dictionary) {
  return (dict.lot.units as Record<string, string>)[u] ?? u;
}

/** Quantity and unit inputs for search and the buy box: "50 000" + "t". */
export function QtyFields({ want, unit, dict, className = "" }: { want: Want | null; unit?: string; dict: Dictionary; className?: string }) {
  return (
    <span className={`inline-flex ${className}`}>
      <input name="qty" type="number" min={0} step="any" defaultValue={want?.qty} placeholder={dict.lot.qtyPlaceholder} aria-label={dict.lot.qty} className="w-32 border border-blue-300 bg-white px-2 py-1" data-testid="qty-input" />
      <select name="qu" defaultValue={want && want.unit !== "auto" ? want.unit : unit ?? ""} aria-label={dict.lot.unit} className="border border-s-0 border-blue-300 bg-white px-1 py-1" data-testid="qty-unit">
        {!unit && <option value="">{dict.lot.unitAuto}</option>}
        {QTY_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u, dict)}</option>)}
      </select>
    </span>
  );
}

function supplyText(s: Supply, dict: Dictionary) {
  const x = dict.lot;
  if (s.kind === "stock") return { text: x.supplyStock, tone: "text-emerald-700" };
  if (s.kind === "months") return { text: x.supplyMonths.replace("{n}", String(s.months)), tone: s.months > 3 ? "text-amber-700" : "text-slate-700" };
  if (s.kind === "scaleUp") return { text: x.supplyScale.replace("{n}", String(s.months)), tone: "text-amber-700" };
  return { text: x.supplyUnknown, tone: "text-muted" };
}

/** The buyer's lot on a tile or in the buy box: goods, delivery for the whole lot, total, per unit and supply time. */
export function LotLine({ p, lot, e, duty, sheet, lang, dict, big = false }: { p: { unit: string; currency: string }; lot: Lot; e: Estimate | null; duty?: Duty | null; sheet?: Sheet | null; lang: Locale; dict: Dictionary; big?: boolean }) {
  const x = dict.lot;
  const u = unitLabel(p.unit, dict);
  const want = lot.want.unit === "auto" || lot.want.unit === p.unit ? null : `${fmtN(lot.want.qty, lang)} ${unitLabel(lot.want.unit, dict)}`;
  const head = x.forLot.replace("{qty}", `${fmtN(lot.qty, lang, 3)} ${u}`) + (want ? ` (${want})` : "") + (lot.tons != null && p.unit !== "t" ? ` · ${x.tons.replace("{n}", fmtN(lot.tons, lang, 2))}` : "");
  // With a cost sheet: delivery is the part the buyer pays on the price's Incoterms, and the total has every cost.
  const delivery = e ? (sheet ? sheet.lines.filter((l) => l.group === "transport" && l.payer === "buyer").reduce((a, l) => a + (l.amount ?? 0), 0) : convertSafe(e)) : null;
  const total = lot.goods + (delivery ?? 0);
  const full = sheet ? sheet.total : total + (duty && e ? taxesOn(total, duty, lot.goods).duty : 0); // with import duty, VAT apart (usually recoverable)
  const other = sheet ? sheet.total - total - dutyInSheet(sheet, "buyer") : 0;
  const sup = supplyText(lot.supply, dict);
  const row = "flex justify-between gap-2";
  return (
    <div className={`mt-1.5 border-t border-dashed border-line pt-1.5 ${big ? "text-sm" : "text-xs"}`} data-testid="lot">
      <div className="font-medium text-slate-800" data-testid="lot-head">{head}</div>
      {lot.belowMoq && <div className="text-amber-700" data-testid="lot-moq">{x.belowMoq.replace("{n}", `${fmtN(lot.moq, lang, 3)} ${u}`)}</div>}
      <div className={row}><span className="text-muted">{x.goods} · {formatMoney(lot.unitPrice, p.currency, lang)}/{u}</span><span>{formatMoney(lot.goods, p.currency, lang)}</span></div>
      {e ? (
        <div className={row} data-testid="lot-delivery">
          <span className="text-muted">{x.delivery.replace("{city}", cityName(e.city, lang))} · {e.legs.map((l) => dict.site.landed.modes[l.mode]).join(" → ")} · {dict.site.landed.days.replace("{n}", String(e.days))}</span>
          <span>{formatMoney(delivery!, p.currency, lang)}</span>
        </div>
      ) : (
        <div className="text-muted">{x.noDelivery}</div>
      )}
      <div className={`${row} font-semibold`}><span>{e ? x.total : dict.launch.goodsOnly}</span><b className={`${big ? "text-lg" : "text-[15px]"} text-emerald-700`} data-testid="lot-total">{formatMoney(total, p.currency, lang)}</b></div>
      {duty && e && <DutyRows duty={duty} value={total} goods={lot.goods} sheet={sheet} currency={p.currency} lang={lang} dict={dict} big={big} />}
      {sheet && other > 0.005 && <div className={row} data-testid="lot-other"><span className="text-muted">{dict.costs.otherShort}</span><span>+ {formatMoney(other, p.currency, lang)}</span></div>}
      {sheet && <div className={`${row} font-semibold`}><span>{dict.costs.total}</span><b className={`${big ? "text-lg" : "text-[15px]"} text-emerald-800`} data-testid="lot-full">{formatMoney(sheet.total, p.currency, lang)}</b></div>}
      <div className="text-end"><Suspense fallback={null}><InDisplay amount={full} currency={p.currency} lang={lang} dict={dict} /></Suspense></div>
      <div className="text-end text-muted" data-testid="lot-per-unit">{x.perUnit.replace("{price}", formatMoney(full / lot.qty, p.currency, lang)).replace("{unit}", u)}</div>
      <div className={sup.tone} data-testid="lot-supply">{sup.text}</div>
    </div>
  );
}

/** Delivery of the whole lot in the product currency (perUnit × qty keeps the conversion done by the estimate). */
function convertSafe(e: Estimate) {
  return e.perUnit * e.lot.qty;
}
