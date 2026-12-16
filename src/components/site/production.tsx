import { flag } from "@/components/site/blocks";
import { countryExport } from "@/lib/export-stats";
import { getHsPlatformStats } from "@/lib/queries";
import { countryName, formatNumber } from "@/lib/money";
import type { Dictionary, Locale } from "@/lib/i18n";

type Cap = { unit: string; stock?: unknown; capacityMonth?: unknown; capacityMaxMonth?: unknown; capacityRampDays?: number | null };

const num = (v: unknown) => (v == null ? null : Number(v));

/** One line for a catalog tile: "Capacity: 5 000 t/month (up to 9 000)". */
export function CapacityLine({ p, lang, dict }: { p: Cap; lang: Locale; dict: Dictionary }) {
  const c = dict.production;
  const month = num(p.capacityMonth);
  if (!month) return null;
  const max = num(p.capacityMaxMonth);
  return (
    <div className="text-xs leading-4 text-slate-600" data-testid="capacity-line">
      {c.capacity}: <span className="font-medium text-slate-800">{c.perMonth.replace("{n}", formatNumber(month, lang)).replace("{unit}", p.unit)}</span>
      {max && max > month ? <span className="text-muted"> {c.upTo.replace("{n}", formatNumber(max, lang))}</span> : null}
    </div>
  );
}

/** Rows of the buy-box facts: capacity per month and how far and how fast it can grow. */
export function CapacityRows({ p, lang, dict }: { p: Cap; lang: Locale; dict: Dictionary }) {
  const c = dict.production;
  const month = num(p.capacityMonth);
  const max = num(p.capacityMaxMonth);
  if (!month) return null;
  return (
    <>
      <dt className="text-muted">{c.capacity}</dt>
      <dd data-testid="capacity">{c.perMonth.replace("{n}", formatNumber(month, lang)).replace("{unit}", p.unit)}</dd>
      {max && max > month && (
        <>
          <dt className="text-muted">{c.scaleUp}</dt>
          <dd data-testid="capacity-max">
            {c.perMonth.replace("{n}", formatNumber(max, lang)).replace("{unit}", p.unit)}
            {p.capacityRampDays ? <span className="block text-xs text-slate-400">{c.rampIn.replace("{n}", String(p.capacityRampDays))}</span> : null}
          </dd>
        </>
      )}
    </>
  );
}


/** "Production in the country": world export statistics of the commodity group and the platform's own numbers. */
export async function CountryProduction({ p, lang, dict }: { p: { hsCode: string | null; originCountry: string; unit: string }; lang: Locale; dict: Dictionary }) {
  const c = dict.production;
  const stat = await countryExport(p.hsCode, p.originCountry);
  const own = await getHsPlatformStats(p.hsCode, p.originCountry);
  if (!stat && !own) return null;
  const country = countryName(p.originCountry, lang);
  const usd = (m: number, _l: Locale) =>
    m >= 1000 ? c.usdBn.replace("{n}", new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(m / 1000)) : c.usdM.replace("{n}", new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(m));
  return (
    <section id="country-stats" className="scroll-mt-4" data-testid="country-stats">
      <h2 className="mb-4 text-[26px] text-black">{c.title.replace("{country}", country)}</h2>
      <div className="grid gap-5 md:grid-cols-2">
        {stat && (
          <div className="border border-line p-5 text-sm">
            <div className="text-muted">{c.exportGroup.replace("{hs}", p.hsCode ?? "").replace("{group}", stat.group)}</div>
            {stat.country ? (
              <>
                <div className="mt-2 text-[26px] font-bold text-navy" data-testid="country-export">{usd(stat.country.usdM, lang)}</div>
                <div className="text-muted">{c.exportOf.replace("{country}", country).replace("{year}", String(stat.country.year))}</div>
                <div className="mt-2">
                  {c.rank.replace("{rank}", String(stat.country.rank)).replace("{n}", String(stat.countries))} · {c.share.replace("{p}", new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(stat.country.share * 100))}
                </div>
              </>
            ) : (
              <div className="mt-2 text-muted">{c.noCountryData.replace("{country}", country)}</div>
            )}
            <div className="mt-3 text-xs text-muted">{c.topExporters}</div>
            <ol className="mt-1 space-y-0.5">
              {stat.top.map((r, i) => (
                <li key={r.code} className={`flex justify-between gap-2 ${r.code === p.originCountry ? "font-semibold text-navy" : ""}`}>
                  <span>{i + 1}. {flag(r.code)} {countryName(r.code, lang)}</span><span>{usd(r.usdM, lang)}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-[11px] text-muted">
              {c.source}{" "}
              {stat.source === "COMTRADE" ? (
                <a href="https://comtradeplus.un.org/" target="_blank" rel="noopener noreferrer" className="underline">UN Comtrade API</a>
              ) : (
                <><a href="https://statbase.ru/datasets/trade/export-goods-sitc4/" target="_blank" rel="noopener noreferrer" className="underline">statbase.ru</a> · UN Comtrade</>
              )}
              {" "}· {c.world}: {usd(stat.worldUsdM, lang)} · <span data-testid="stats-updated">{c.updated.replace("{date}", new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(stat.fetchedAt))}</span>
            </p>
          </div>
        )}
        {own && own.producersWorld > 0 && (
          <div className="border border-line p-5 text-sm">
            <div className="text-muted">{c.onPlatform}</div>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
              <dt>{c.producersIn.replace("{country}", country)}</dt><dd className="text-end font-semibold" data-testid="producers-country">{own.producers}</dd>
              <dt>{c.producersWorld}</dt><dd className="text-end font-semibold">{own.producersWorld} · {c.countries.replace("{n}", String(own.countries))}</dd>
              {own.sameUnit && own.capacityWorld > 0 && (
                <>
                  <dt>{c.capacityIn.replace("{country}", country)}</dt><dd className="text-end">{c.perMonth.replace("{n}", formatNumber(own.capacity, lang)).replace("{unit}", p.unit)}</dd>
                  <dt>{c.capacityWorld}</dt><dd className="text-end">{c.perMonth.replace("{n}", formatNumber(own.capacityWorld, lang)).replace("{unit}", p.unit)}</dd>
                </>
              )}
            </dl>
            <p className="mt-3 text-[11px] text-muted">{c.platformNote}</p>
          </div>
        )}
      </div>
    </section>
  );
}
