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
 *   under Section 232 are exempt from the forced-labour duty.
 * Sources: the forced-labour rates and exempt goods come from the USTR notice of 2026-07-23 (ustr.gov, "FLIP 301 Investigation
 * Final Action"); the rest from greatlakescustomslaw.com, shapiro.com/tariffs, htshero.com (broker summaries).
 */
export const US_TARIFFS_AS_OF = "2026-12-22";

const FORCED_10 = ["AR", "BD", "KH", "CA", "EC", "SV", "GT", "HN", "IN", "ID", "JO", "MY", "MX", "PK", "LK", "TT", "GB"];
const FORCED_125 = ["DZ", "AO", "AU", "BS", "BH", "BR", "CL", "CN", "CO", "CR", "DO", "EG", "GY", "HK", "IQ", "IL", "KZ", "KW", "LY", "MA", "NZ", "NI", "NG", "NO", "OM", "PE", "PH", "QA", "RU", "SA", "SG", "ZA", "TH", "TR", "AE", "UY", "VE", "VN"];
const CEILING: Record<string, number> = { ...Object.fromEntries(EU.map((c) => [c, 10])), TW: 10, JP: 12.5, KR: 12.5, CH: 12.5 };
/** Countries that pay the HTS column 2 rate instead of the general one. */
export const COLUMN_2 = ["RU", "BY", "CU", "KP"];
/** Rates for Russian goods that replace column 2, by the chapter 99 footnote of the HTS line (U.S. note 30 to chapter 99). */
export const RUSSIA_RATES: Record<string, number> = { "9903.90.08": 35, "9903.90.09": 70 };

const CORE = ["7206", "7207", "7208", "7209", "7210", "7211", "7212", "7213", "7214", "7215", "7216", "7217", "7218", "7219", "7220", "7221", "7222", "7223", "7224", "7225", "7226", "7227", "7228", "7229", "7301", "7302", "7304", "7305", "7306", "7601", "7604", "7605", "7606", "7607", "7608", "7609", "7406", "7407", "7408", "7409", "7410", "7411", "7412"];
const DERIVED = ["7303", "7307", "7308", "7309", "7310", "7311", "7312", "7313", "7314", "7315", "7316", "7317", "7318", "7320", "7321", "7322", "7323", "7324", "7325", "7326", "7413", "7415", "7418", "7419", "7610", "7611", "7612", "7613", "7614", "7615", "7616"];

/**
 * Goods exempt from the forced-labour duty: U.S. note 52 (b) for every country ("all") and (j) for one country more. Codes are
 * shortened to the longest group whose every line of the HTS (December 2026) is exempt, so a code listed only in part still
 * pays. Not here: exemptions by use (medicine ingredients, aircraft parts) and free-trade-agreement textiles.
 */
const exemptCodes = Object.fromEntries(Object.entries(EXEMPT).map(([k, v]) => [k, v.split(" ")]));
function labourExempt(exporter: string, hs: string) {
  const lists = [exemptCodes.all, exemptCodes[EU.includes(exporter) ? "EU" : exporter] ?? []];
  return lists.some((l) => l.some((c) => hs.startsWith(c)));
}

export type UsExtra = { kind: "us232" | "us301" | "usLabour" | "usOther"; rate: Rate | null; range?: string };

/** Extra duties for goods of `exporter` origin under `hs`; `notes`: chapter 99 references of the HTS lines, null when the HTS is not loaded. */
export function usExtras(exporter: string, hs: string, mfnPct: number | null, notes: string[] | null): UsExtra[] {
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
  if (!pct232 && !labourExempt(exporter, hs)) {
    const add = CEILING[exporter] != null ? (mfnPct == null ? null : Math.max(0, CEILING[exporter] - mfnPct)) : FORCED_10.includes(exporter) ? 10 : FORCED_125.includes(exporter) ? 12.5 : 0;
    if (add == null) out.push({ kind: "usLabour", rate: null, range: `≤ ${CEILING[exporter]}%` });
    else if (add > 0) out.push({ kind: "usLabour", rate: { pct: add } });
  }
  return out;
}
