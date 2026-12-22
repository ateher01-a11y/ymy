/**
 * Import duty and VAT for a product arriving in the buyer's country. Duty: the importing territory's MFN rate for the
 * product's HS code (WITS/UNCTAD TRAINS), zero inside customs unions and common markets. VAT: the standard import
 * VAT/GST rate of the importing country, charged on goods + delivery + duty. Estimates: preferential rates of free
 * trade agreements are shown as a possible saving. Where the official tariff is loaded (tariff-live.ts: EU, UK; open-tariffs: EAEU, US, CA, BR, TR,
 * NO, JP, AU; or the operator's CSV), it replaces WITS and adds anti-dumping, additional and over-quota duties by origin.
 */
import type { Leaf, Measure, MeasureKind } from "@/lib/tariff-live";
import { rateAmount, type Rate, type RateBase } from "@/lib/tariff-rate";
import { COLUMN_2, usExtras } from "@/lib/us-tariffs";
import { EU } from "@/lib/eu";

export { EU };
/** Customs unions and common markets whose members trade without import duties between each other. */
export const UNIONS: Record<string, string[]> = {
  EU,
  EAEU: ["AM", "BY", "KZ", "KG", "RU"],
  GCC: ["AE", "BH", "KW", "OM", "QA", "SA"],
  MERCOSUR: ["AR", "BR", "PY", "UY"],
};

/** Customs territory whose tariff applies to imports into the country (EU members share one tariff). */
export function territoryOf(country: string) {
  return EU.includes(country) ? "EU" : country;
}

export function unionOf(a: string, b: string) {
  return Object.entries(UNIONS).find(([, m]) => m.includes(a) && m.includes(b))?.[0] ?? null;
}

/**
 * Standard VAT / GST on imports, percent, 2026 (rounded; reduced rates for food, medicine etc. are not applied).
 * US: no federal VAT (state sales taxes are not import taxes); HK, QA, KW: none.
 */
export const VAT: Record<string, number> = {
  AE: 5, AM: 20, AO: 14, AR: 21, AT: 20, AU: 10, AZ: 18, BD: 15, BE: 21, BG: 20, BR: 17, BY: 20, CA: 5, CH: 8.1, CL: 19,
  CN: 13, CO: 19, CY: 19, CZ: 21, DE: 19, DJ: 10, DK: 25, DZ: 19, EE: 24, EG: 14, ES: 21, FI: 25.5, FR: 20, GB: 20, GE: 18,
  GH: 15, GR: 24, HK: 0, HR: 25, HU: 27, ID: 11, IE: 23, IL: 18, IN: 18, IR: 10, IT: 22, JP: 10, KE: 16, KG: 12, KR: 10,
  KW: 0, KZ: 16, LK: 18, LT: 21, LU: 17, LV: 21, MA: 20, MN: 10, MT: 18, MX: 16, MY: 10, NG: 7.5, NL: 21, NO: 25, NZ: 15,
  OM: 5, PA: 7, PE: 18, PH: 12, PK: 18, PL: 23, PT: 23, QA: 0, RO: 21, RS: 20, RU: 22, SA: 15, SE: 25, SG: 9, SI: 22,
  SK: 23, TH: 7, TJ: 14, TM: 15, TR: 20, TW: 5, UA: 20, US: 0, UY: 22, UZ: 12, VN: 10, ZA: 15,
};

/** Countries that charge duty on the FOB value: international freight and insurance are not in the customs value. */
const FOB_VALUE = ["US", "CA", "AU", "NZ", "ZA"];
export const dutyBase = (importer: string): "FOB" | "CIF" => (FOB_VALUE.includes(importer) ? "FOB" : "CIF");

/** Free-trade agreements where a certificate of origin may bring the duty to zero: a hint for tariffs without preference data. */
const EAEU_FTA = ["AZ", "TJ", "TM", "UZ", "MD", "RS", "VN", "IR", "AE"];
const FTA_GROUPS: string[][] = [
  ["US", "CA", "MX"],
  ["CN", "JP", "KR", "AU", "NZ", "ID", "MY", "TH", "VN", "SG", "PH"],
];
const FTA_OF: Record<string, string[]> = {
  AU: ["NZ", "SG", "US", "TH", "CL", "MY", "BN", "ID", "VN", "PH", "KH", "LA", "MM", "KR", "JP", "CN", "HK", "PE", "IN", "GB", "AE", "CA", "MX"],
  BR: ["BO", "CL", "PE", "CO", "EC", "IL", "EG", "MX"],
};
/** Official tariffs that are loaded without the rates of trade agreements. */
const NO_PREFERENCES = [...UNIONS.EAEU, "AU", "BR"];
export function ftaHint(a: string, b: string) {
  if (FTA_OF[a]?.includes(b) || FTA_OF[b]?.includes(a)) return true;
  const eaeu = UNIONS.EAEU;
  return (eaeu.includes(a) && EAEU_FTA.includes(b)) || (eaeu.includes(b) && EAEU_FTA.includes(a)) || FTA_GROUPS.some((g) => g.includes(a) && g.includes(b));
}

export type DutyExtra = {
  kind: "antidumping" | "countervailing" | "additional" | "overQuota" | "us232" | "us301" | "usLabour" | "usOther";
  rate: Rate | null; // null: in force, the rate depends on the exact code
  counted: boolean; // false: applies to part of the codes, or only over the quota
  range?: string;
};

export type Duty = {
  importer: string;
  exporter: string;
  union: string | null; // duty-free inside this union
  dutyPct: number | null; // null: rates for the importer not loaded yet, or no line for the HS code
  rate?: Rate; // full rate with the amount per kg or piece, when known
  range?: [number, number]; // min–max over HS 6-digit lines when the product has only a 4-digit heading
  specific: boolean;
  year?: number;
  asOf?: string; // date of the official tariff (YYYY-MM-DD) instead of the WITS year
  base?: "CIF" | "FOB"; // customs value; by the importer when not given
  extras?: DutyExtra[];
  quotaPct?: number; // rate while the tariff quota lasts
  prefPct?: number; // rate with a certificate of origin
  fta?: boolean; // an agreement exists, the rate is not known
  banned?: boolean;
  defence?: boolean; // the tariff lists trade defence measures: none in extras means that there are none
  vatPct: number | null;
  status: "union" | "ok" | "pending" | "nodata" | "nohs" | "domestic";
};

export type LiveSet = { hs: string; asOf: string; leaves: Leaf[] };
export type TariffData = { year: number | null; status: string; lines: { hs6: string; ratePct: number; specific: boolean }[]; live?: LiveSet[] } | null;

const applies = (m: Measure, exporter: string, importer?: string) => (m.o.includes("*") || m.o.includes(exporter)) && !m.x?.includes(exporter) && (!m.i || (!!importer && m.i.includes(importer)));
const weight = (r: Rate) => r.pct + (r.sp ? r.sp.amount / r.sp.of : 0);
const top = (l: Rate[]) => l.reduce((a, b) => (weight(b) > weight(a) ? b : a));

/** Tariff lines under the product's code; a 4-digit code takes every subheading of it. */
function liveLeaves(hs: string, data: TariffData) {
  const key = hs.slice(0, Math.min(6, hs.length));
  const sets = (data?.live ?? []).filter((s) => s.hs === key);
  const use = sets.length ? sets : (data?.live ?? []).filter((s) => s.hs.startsWith(key));
  const leaves = use.flatMap((s) => s.leaves);
  // A national code (8–10 digits) of the same tariff narrows the list.
  const exact = hs.length > 6 ? leaves.filter((l) => l.code.startsWith(hs)) : [];
  return { leaves: exact.length ? exact : leaves, asOf: use.map((s) => s.asOf).sort()[0] };
}

/** Duty and VAT for goods of `exporter` origin imported into `importer` under HS code `hs`. */
export function dutyFor(importer: string, exporter: string, hsCode: string | null | undefined, data: TariffData): Duty {
  const hs = (hsCode ?? "").replace(/\D/g, "");
  const vatPct = VAT[importer] ?? null;
  const base = { importer, exporter, specific: false, vatPct, union: null as string | null, base: dutyBase(importer), extras: [] as DutyExtra[] };
  if (importer === exporter) return { ...base, dutyPct: 0, vatPct: null, status: "domestic" };
  const union = unionOf(importer, exporter);
  if (union) return { ...base, union, dutyPct: 0, status: "union" };
  if (hs.length < 4) return { ...base, dutyPct: null, status: "nohs" };

  const { leaves, asOf } = liveLeaves(hs, data);
  const general = leaves.flatMap((l) => { const r = l.m.filter((m) => m.k === "mfn" && applies(m, exporter, importer)); const own = r.filter((m) => m.i || !m.o.includes("*")); return r.length ? [top((own.length ? own : r).map((m) => m.r))] : []; });
  let d: Duty & { extras: DutyExtra[] };
  if (general.length) {
    const rates = general.map((r) => r.pct);
    const min = Math.min(...rates), max = Math.max(...rates);
    const avg = Math.round((rates.reduce((s, r) => s + r, 0) / rates.length) * 100) / 100;
    const withSp = general.filter((r) => r.sp);
    // Amounts per kg or piece are averaged like the percents, when all of them are in the same unit and currency.
    const first = withSp[0]?.sp;
    const same = first && withSp.every((r) => r.sp!.per === first.per && r.sp!.currency === first.currency);
    const rate: Rate = general.length === 1 ? general[0] : same
      ? { pct: avg, sp: { ...first, amount: withSp.reduce((s, r) => s + (r.sp!.amount / r.sp!.of) * first.of, 0) / general.length }, mode: "add" }
      : { pct: avg };
    d = { ...base, dutyPct: avg, rate, range: min !== max ? [min, max] : undefined, specific: withSp.length > 0 || general.some((r) => r.unread), asOf, status: "ok" };
  } else {
    if (!data || data.status !== "OK") return { ...base, dutyPct: null, status: data ? "nodata" : "pending", fta: ftaHint(importer, exporter) || undefined, extras: importer === "US" ? extrasUS(exporter, hs, null, null) : [] };
    const key = hs.slice(0, Math.min(6, hs.length));
    const hits = data.lines.filter((l) => l.hs6.startsWith(key));
    if (!hits.length) return { ...base, dutyPct: null, status: "nodata", year: data.year ?? undefined };
    // US column 2 (Russia, Belarus, Cuba, North Korea) is not in WITS: its general rate would mislead.
    if (importer === "US" && COLUMN_2.includes(exporter)) return { ...base, dutyPct: null, status: "nodata", extras: extrasUS(exporter, hs, null, null) };
    const rates = hits.map((l) => l.ratePct);
    const avg = rates.reduce((s, r) => s + r, 0) / rates.length;
    const min = Math.min(...rates), max = Math.max(...rates);
    d = { ...base, dutyPct: Math.round(avg * 100) / 100, range: min !== max ? [min, max] : undefined, specific: hits.some((l) => l.specific), year: data.year ?? undefined, status: "ok" };
  }

  // Duties on top, by origin. Counted when every line under the code has them, a warning when only some do.
  for (const kind of ["antidumping", "countervailing", "additional", "overQuota"] as const satisfies MeasureKind[]) {
    const per = leaves.map((l) => l.m.filter((m) => m.k === kind && applies(m, exporter, importer) && weight(m.r) > 0)).filter((r) => r.length);
    if (!per.length) continue;
    const all = per.length === leaves.length && per.every((r) => r.some((m) => !m.part));
    const sure = per.flatMap((r) => { const l = r.filter((m) => !all || !m.part); return l.length ? [top(l.map((m) => m.r))] : []; });
    d.extras.push({ kind, rate: top(sure), counted: all && kind !== "overQuota" });
  }
  if (leaves.length && leaves.every((l) => l.notes?.includes("defence"))) d.defence = true;
  if (importer === "US") d.extras.push(...extrasUS(exporter, hs, d.dutyPct, leaves.length ? leaves : null));
  d.banned = leaves.length > 0 && leaves.every((l) => l.m.some((m) => m.k === "ban" && applies(m, exporter, importer))) ? true : undefined;
  const quotas = leaves.map((l) => l.m.filter((m) => m.k === "quota" && applies(m, exporter, importer)).map((m) => m.r.pct));
  if (leaves.length && quotas.every((p) => p.length)) {
    const pct = Math.max(...quotas.map((p) => Math.min(...p)));
    if (d.dutyPct != null && pct < d.dutyPct) d.quotaPct = pct;
  }
  const prefs = leaves.map((l) => l.m.filter((m) => m.k === "pref" && applies(m, exporter, importer)).map((m) => (m.r.pct || (!m.r.sp && !m.r.unread) ? m.r.pct : Infinity))); // an amount per kg alone is no percent
  if (leaves.length && prefs.every((p) => p.length)) {
    const pct = Math.max(...prefs.map((p) => Math.min(...p)));
    if (d.dutyPct != null && pct < d.dutyPct) d.prefPct = pct;
  } else if ((!leaves.length || NO_PREFERENCES.includes(importer)) && d.dutyPct && ftaHint(importer, exporter)) d.fta = true;
  return d;
}

export function extrasUS(exporter: string, hs: string, mfn: number | null, leaves: Leaf[] | null): DutyExtra[] {
  // Every line must be on the same China list for the rate to be counted.
  const lists = leaves?.map((l) => (l.notes ?? []).filter((x) => x.startsWith("9903.88.")).sort().join());
  const mixed = !!lists && new Set(lists).size > 1;
  return usExtras(exporter, hs, mfn, leaves && !mixed ? leaves.flatMap((l) => l.notes ?? []) : null).map((e) => ({ ...e, counted: e.rate != null }));
}

export type DutyValue = Omit<RateBase, "value"> & { cif: number; goods: number };
/** Amounts of the duty and of each counted extra on a lot. */
export function dutyAmounts(d: Duty, v: DutyValue) {
  const value = (d.base ?? dutyBase(d.importer)) === "FOB" ? v.goods : v.cif;
  const of = (r: Rate) => rateAmount(r, { ...v, value });
  const main = d.dutyPct == null ? null : of(d.rate ?? { pct: d.dutyPct });
  const extras = (d.extras ?? []).map((e) => ({ ...e, ...(e.rate ? of(e.rate) : { amount: null as number | null, exact: false }) }));
  const total = (main?.amount ?? 0) + extras.reduce((s, e) => s + (e.counted ? e.amount ?? 0 : 0), 0);
  return { value, main: main?.amount ?? null, exact: main?.exact ?? false, extras, total };
}

/** Percent of all counted duties, amounts per kg apart: for tiles. */
export const dutyPctTotal = (d: Duty) => (d.dutyPct == null ? null : Math.round((d.dutyPct + (d.extras ?? []).reduce((s, e) => s + (e.counted ? e.rate?.pct ?? 0 : 0), 0)) * 100) / 100);

/** Amounts on a value (goods + delivery) without a cost sheet: duty in percent, then VAT on value + duty. */
export function taxesOn(value: number, d: Duty, goods = value) {
  const duty = (((d.base ?? dutyBase(d.importer)) === "FOB" ? goods : value) * (dutyPctTotal(d) ?? 0)) / 100;
  const vat = d.vatPct != null ? ((value + duty) * d.vatPct) / 100 : 0;
  return { duty, vat };
}
