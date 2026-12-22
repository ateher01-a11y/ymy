import type { Rate } from "./tariff-rate";
import { EU } from "./eu";
import EXEMPT from "@/data/us-labour-exempt.json";

/**
 * Additional US duties on top of the HTS "general" rate, as in force in December 2026. The HTS lines refer to them only
 * through chapter 99, so the country rates are kept here. Check on every change of the US trade policy.
 *
 * - IEEPA tariffs ended on 2026-02-24 and Section 122 on 2026-07-24: not here.
 * - Section 301 on China: lists 1–3 25%, list 4A 7.5%, by the 9903.88.xx footnote of the HTS line.
 * - Section 301 "forced labour" since 2026-07-24: +10% or +12.5% by country; for the EU and Taiwan (10%), Japan, Korea and
 *   Switzerland (12.5%) the rate is a ceiling that already includes the general duty.
 * - Section 232 since 2026-04-06, on the full value: 50% core steel, aluminium and copper articles, 25% derivatives; goods
 *   under Section 232 are exempt from the forced-labour duty, and so are the codes of data/us-labour-exempt.json.
 * Sources: greatlakescustomslaw.com, shapiro.com/tariffs, htshero.com (broker summaries, not the official text).
 */
export const US_TARIFFS_AS_OF = "2026-12-22";

const FORCED_10 = ["AR", "BD", "KH", "CA", "EC", "SV", "GT", "HN", "IN", "ID", "JO", "MY", "MX", "PK", "LK", "TT", "GB"];
const FORCED_125 = ["DZ", "AO", "AU", "BS", "BH", "BR", "CL", "CN", "CO", "CR", "DO", "EG", "GY", "HK", "IQ", "IL", "KZ", "KW", "LY", "MA", "NZ", "NI", "NG", "NO", "OM", "PE", "PH", "QA", "RU", "SA", "SG", "ZA", "TH", "TR", "AE", "UY", "VE", "VN"];
const CEILING: Record<string, number> = { ...Object.fromEntries(EU.map((c) => [c, 10])), TW: 10, JP: 12.5, KR: 12.5, CH: 12.5 };
/** Countries that pay the HTS column 2 rate instead of the general one. */
export const COLUMN_2 = ["RU", "BY", "CU", "KP"];

const CORE = ["7206", "7207", "7208", "7209", "7210", "7211", "7212", "7213", "7214", "7215", "7216", "7217", "7218", "7219", "7220", "7221", "7222", "7223", "7224", "7225", "7226", "7227", "7228", "7229", "7301", "7302", "7304", "7305", "7306", "7601", "7604", "7605", "7606", "7607", "7608", "7609", "7406", "7407", "7408", "7409", "7410", "7411", "7412"];
const DERIVED = ["7303", "7307", "7308", "7309", "7310", "7311", "7312", "7313", "7314", "7315", "7316", "7317", "7318", "7320", "7321", "7322", "7323", "7324", "7325", "7326", "7413", "7415", "7418", "7419", "7610", "7611", "7612", "7613", "7614", "7615", "7616"];

/**
 * Codes exempt from the forced-labour duty (U.S. note 52 (b), and (j) for goods of particular countries), shortened to 4 or
 * 6 digits where every line under them is exempt. Exemptions by use (medicines, civil aircraft), by product name and by
 * trade agreement claim are not here: the duty is shown for them.
 */
const exemptAll: string[] = EXEMPT.all;
const exemptBy: Record<string, string[] | undefined> = EXEMPT.by;
/** Whether the codes are exempt: all of them, some of the US lines under them, or none. */
export function labourExempt(exporter: string, codes: string[]): "all" | "part" | "none" {
  const list = [...exemptAll, ...(exemptBy[EU.includes(exporter) ? "EU" : exporter] ?? [])];
  const full = codes.filter((c) => list.some((p) => c.startsWith(p))).length;
  if (codes.length && full === codes.length) return "all";
  return full || codes.some((c) => list.some((p) => p.startsWith(c))) ? "part" : "none";
}

export type UsExtra = { kind: "us232" | "us301" | "usLabour" | "usOther"; rate: Rate | null; range?: string; part?: boolean };

/** Extra duties for goods of `exporter` origin under `hs`; `notes`: chapter 99 references of the HTS lines, null when the HTS is not loaded; `lines`: the HTS lines' own codes. */
export function usExtras(exporter: string, hs: string, mfnPct: number | null, notes: string[] | null, lines: string[] | null = null): UsExtra[] {
  const h4 = hs.slice(0, 4);
  const out: UsExtra[] = [];
  let pct232 = 0;
  if (CORE.includes(h4)) pct232 = exporter === "RU" && h4.startsWith("76") ? 200 : exporter === "GB" ? 25 : 50;
  else if (DERIVED.includes(h4)) pct232 = exporter === "RU" && h4.startsWith("76") ? 200 : exporter === "GB" ? 15 : 25;
  else if (h4 === "8703" || h4 === "8704") pct232 = 25;
  else if (h4 === "8702" || h4 === "4407") pct232 = 10;
  if (pct232) out.push({ kind: "us232", rate: { pct: pct232 } });
  if (exporter === "CN") {
    if (!notes) out.push({ kind: "us301", rate: null, range: "7.5–25%" });
    else {
      const pct = notes.some((x) => /^9903\.88\.0[1-4]$/.test(x)) ? 25 : notes.includes("9903.88.15") ? 7.5 : 0;
      if (pct) out.push({ kind: "us301", rate: { pct } });
    }
  }
  // Section 301 on Brazil and Section 338 on Canada are in force, their rates by product are not in our sources.
  if (exporter === "BR" || exporter === "CA") out.push({ kind: "usOther", rate: null });
  // Digits after the sixth are national: without the HTS lines they may come from another country's tariff.
  const exempt = hs.length < 4 ? "none" : labourExempt(exporter, lines?.length ? lines : [hs.slice(0, 6)]);
  if (!pct232 && exempt !== "all") {
    const add = CEILING[exporter] != null ? (mfnPct == null ? null : Math.max(0, CEILING[exporter] - mfnPct)) : FORCED_10.includes(exporter) ? 10 : FORCED_125.includes(exporter) ? 12.5 : 0;
    if (add == null) out.push({ kind: "usLabour", rate: null, range: `≤ ${CEILING[exporter]}%` });
    else if (add > 0) out.push({ kind: "usLabour", rate: { pct: add }, ...(exempt === "part" ? { part: true } : {}) });
  }
  return out;
}
