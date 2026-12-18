import Link from "next/link";
import { getFx } from "@/lib/fx-server";
import { getWorldStats } from "@/lib/commodities-server";
import { compareWorld, EXCHANGE, type Benchmark, type BenchStats, type Verdict, type WorldCompare } from "@/lib/commodities";
import { convert, formatMoney } from "@/lib/money";
import type { Dictionary, Locale } from "@/lib/i18n";

type Comparable = Parameters<typeof compareWorld>[0];

export const pct = (v: number, lang: Locale) => `${new Intl.NumberFormat(lang, { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 }).format(Math.abs(v))}%`;
const signed = (v: number, lang: Locale) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${pct(v, lang)}`;
export const monthLabel = (m: string, lang: Locale) => new Intl.DateTimeFormat(lang, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
export const benchName = (b: Benchmark, lang: Locale) => (lang === "ru" ? b.ru : b.en);
const tone: Record<Verdict, string> = { below: "text-emerald-700", level: "text-slate-700", above: "text-amber-700" };

export function verdictText(w: WorldCompare, dict: Dictionary, lang: Locale, short = false) {
  const d = dict.world;
  const p = pct(w.diffPct, lang);
  if (w.verdict === "level") return short ? d.tileLevel : d.verdictLevel;
  return (short ? (w.verdict === "below" ? d.tileBelow : d.tileAbove) : w.verdict === "below" ? d.verdictBelow : d.verdictAbove).replace("{p}", p);
}

/** Catalog tile line: the price against the world benchmark. */
export async function WorldBadge({ p, price, lang, dict }: { p: Comparable; price: number; lang: Locale; dict: Dictionary }) {
  const [{ stats }, fx] = await Promise.all([getWorldStats(), getFx(lang)]);
  const w = compareWorld(p, price, stats, fx.rates);
  if (!w) return null;
  return (
    <div className={`text-xs leading-4 ${tone[w.verdict]}`} data-testid="world-badge" data-verdict={w.verdict} title={`${dict.world.bench}: ${benchName(w.bench, lang)}`}>
      {w.verdict === "below" ? "▼" : w.verdict === "above" ? "▲" : "●"} {verdictText(w, dict, lang, true)}
    </div>
  );
}

function Spark({ series }: { series: { month: string; usd: number }[] }) {
  const s = series.slice(-13);
  if (s.length < 3) return null;
  const vals = s.map((x) => x.usd);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const pts = s.map((x, i) => `${(i / (s.length - 1)) * 160},${max === min ? 20 : 38 - ((x.usd - min) / (max - min)) * 36}`).join(" ");
  return (
    <svg viewBox="0 0 160 40" className="h-10 w-40" aria-hidden>
      <polyline points={pts} fill="none" stroke="#364F9D" strokeWidth="2" />
    </svg>
  );
}

function money(usd: number, cur: string, rates: Record<string, number>, lang: Locale) {
  return formatMoney(convert(usd, "USD", cur, rates), cur, lang);
}

/** Product page block: world benchmark price, its trend and the seller's price against it. */
export async function WorldPriceBox({ p, price, incoterm, lang, dict }: { p: Comparable; price: number; incoterm: string; lang: Locale; dict: Dictionary }) {
  const [{ stats, series, imp }, fx] = await Promise.all([getWorldStats(), getFx(lang)]);
  const w = compareWorld(p, price, stats, fx.rates);
  if (!w) return null;
  const d = dict.world;
  const st: BenchStats = w.stats;
  const cur = fx.rates[fx.display] ? fx.display : "USD";
  const unit = d.units[w.bench.unit as keyof typeof d.units] ?? w.bench.unit;
  const ratio = w.perUnitUsd / st.last; // benchmark units in one product unit
  const row = (label: string, value: React.ReactNode, testid?: string) => (
    <div className="flex justify-between gap-3 border-b border-dotted border-line py-1" data-testid={testid}>
      <dt className="text-muted">{label}</dt>
      <dd className="text-end">{value}</dd>
    </div>
  );
  return (
    <section className="border border-line bg-white p-5" data-testid="world-price" data-verdict={w.verdict}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-navy">{d.title}</h3>
          <div className="text-sm text-muted">{d.bench}: <b className="text-slate-800">{benchName(w.bench, lang)}</b> · {d.basis}: {w.bench.basis}</div>
        </div>
        <Spark series={series.get(w.bench.code) ?? []} />
      </div>
      <p className={`mb-3 text-[17px] font-bold ${tone[w.verdict]}`} data-testid="world-verdict">{verdictText(w, dict, lang)}</p>
      <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
        {row(d.last.replace("{month}", monthLabel(st.month, lang)), <>{formatMoney(st.last, "USD", lang)} / {unit}</>, "world-last")}
        {row(d.perUnit.replace("{unit}", p.unit), <b>{money(w.perUnitUsd, cur, fx.rates, lang)}</b>, "world-per-unit")}
        {row(d.avg12, <>{money(st.avg12 * ratio, cur, fx.rates, lang)} / {p.unit}</>)}
        {row(d.range12, <>{money(st.min12 * ratio, cur, fx.rates, lang)} – {money(st.max12 * ratio, cur, fx.rates, lang)}</>)}
        {st.prev != null && row(d.mom, signed((st.last / st.prev - 1) * 100, lang))}
        {st.yearAgo != null && row(d.yoy, signed((st.last / st.yearAgo - 1) * 100, lang))}
      </dl>
      {w.bench.exchanges.length > 0 && (
        <p className="mt-3 text-sm">
          <span className="text-muted">{d.exchanges}: </span>
          {w.bench.exchanges.map((id, i) => (
            <span key={id}>{i > 0 && ", "}<Link href={`/${lang}/exchanges#${id}`} className="text-brand hover:underline">{EXCHANGE.get(id)?.name ?? id}</Link></span>
          ))}
        </p>
      )}
      <p className="mt-3 text-xs text-muted">{d.note.replace("{incoterm}", incoterm)} {imp?.note ? d.source.replace("{source}", imp.note) : ""}</p>
      <Link href={`/${lang}/exchanges`} className="mt-2 inline-block text-sm font-medium text-brand hover:underline">{d.all} →</Link>
    </section>
  );
}
