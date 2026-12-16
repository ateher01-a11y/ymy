import Link from "next/link";
import { CITIES, cityName, originCity, type City } from "@/lib/geo";
import { countryName, formatMoney } from "@/lib/money";
import { getDestination, landedEstimate, unitKg, type Estimate } from "@/lib/delivery";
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
  const from = originCity(p.originCountry, p.company?.country === p.originCountry ? p.company?.city : null);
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
      {compare && <Link href={compare} className="mt-2 inline-block text-sm font-medium text-brand hover:underline" data-testid="compare-delivery">{dict.freight.compare} →</Link>}
    </div>
  );
}
