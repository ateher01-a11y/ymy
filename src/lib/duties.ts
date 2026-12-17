/**
 * Import duty and VAT for a product arriving in the buyer's country. Duty: the importing territory's MFN rate for the
 * product's HS code (WITS/UNCTAD TRAINS), zero inside customs unions and common markets. VAT: the standard import
 * VAT/GST rate of the importing country, charged on goods + delivery + duty. Estimates: preferential rates of free
 * trade agreements, specific duties, excises and fees are not counted yet.
 */

export const EU = ["AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"];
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

export type Duty = {
  importer: string;
  exporter: string;
  union: string | null; // duty-free inside this union
  dutyPct: number | null; // null: rates for the importer not loaded yet, or no line for the HS code
  range?: [number, number]; // min–max over HS 6-digit lines when the product has only a 4-digit heading
  specific: boolean;
  year?: number;
  vatPct: number | null;
  status: "union" | "ok" | "pending" | "nodata" | "nohs" | "domestic";
};

export type TariffData = { year: number | null; status: string; lines: { hs6: string; ratePct: number; specific: boolean }[] } | null;

/** Duty and VAT for goods of `exporter` origin imported into `importer` under HS code `hs`. */
export function dutyFor(importer: string, exporter: string, hs: string | null | undefined, data: TariffData): Duty {
  const vatPct = VAT[importer] ?? null;
  const base = { importer, exporter, specific: false, vatPct, union: null as string | null };
  if (importer === exporter) return { ...base, dutyPct: 0, vatPct: null, status: "domestic" };
  const union = unionOf(importer, exporter);
  if (union) return { ...base, union, dutyPct: 0, status: "union" };
  if (!hs || hs.length < 4) return { ...base, dutyPct: null, status: "nohs" };
  if (!data || data.status !== "OK") return { ...base, dutyPct: null, status: data ? "nodata" : "pending" };
  const key = hs.slice(0, Math.min(6, hs.length));
  const hits = data.lines.filter((l) => l.hs6.startsWith(key));
  if (!hits.length) return { ...base, dutyPct: null, status: "nodata", year: data.year ?? undefined };
  const rates = hits.map((l) => l.ratePct);
  const avg = rates.reduce((s, r) => s + r, 0) / rates.length;
  const min = Math.min(...rates), max = Math.max(...rates);
  return { ...base, dutyPct: Math.round(avg * 100) / 100, range: min !== max ? [min, max] : undefined, specific: hits.some((l) => l.specific), year: data.year ?? undefined, status: "ok" };
}

/** Amounts on a value (goods + delivery, the usual customs base): duty, then VAT on value + duty. */
export function taxesOn(value: number, d: Duty) {
  const duty = d.dutyPct != null ? (value * d.dutyPct) / 100 : 0;
  const vat = d.vatPct != null ? ((value + duty) * d.vatPct) / 100 : 0;
  return { duty, vat };
}
