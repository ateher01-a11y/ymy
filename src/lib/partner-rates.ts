import { convert, type Rates } from "@/lib/money";

/** Services partners can price, and the units that make sense for each. */
export const PARTNER_KINDS = {
  BROKER: ["SHIPMENT", "PCT"], // customs broker, import declaration
  EXPORT_BROKER: ["SHIPMENT", "PCT"],
  PORT_HANDLING: ["TEU", "TON"], // unloading at the port of discharge
  PORT_STORAGE: ["TEU_DAY", "TON_DAY"],
  CERT: ["SHIPMENT"], // conformity certificate or declaration
  INSPECTION: ["SHIPMENT", "PCT"], // before loading, in the seller's country
  INSURANCE: ["PCT"], // of the insured value
  UNLOADING: ["TON", "TEU", "SHIPMENT"], // at the buyer's warehouse
  WAREHOUSE: ["TON_DAY", "TEU_DAY"],
  PAYMENT_AGENT: ["PCT"],
} as const;
export type PartnerKind = keyof typeof PARTNER_KINDS;
export const PARTNER_UNITS = ["SHIPMENT", "TON", "TEU", "TON_DAY", "TEU_DAY", "PCT"] as const;
export type PartnerUnit = (typeof PARTNER_UNITS)[number];

export type PartnerTariff = {
  kind: PartnerKind;
  unit: PartnerUnit;
  country: string;
  cityId?: string | null;
  hsPrefix?: string | null;
  price: number;
  minPrice?: number | null;
  currency: string;
  validUntil?: Date | null;
  partner: string;
};

export type PartnerAsk = { kind: PartnerKind; country: string; cityId?: string; hs?: string | null; tons?: number | null; teus?: number | null; value: number; days: number; currency: string; rates: Rates; now?: Date };

/** The cheapest valid price for the service. Null: no partner covers it, or the lot lacks the weight or containers. */
export function partnerPrice(list: PartnerTariff[], a: PartnerAsk): { amount: number; partner: string } | null {
  const hs = (a.hs ?? "").replace(/\D/g, "");
  const now = a.now ?? new Date();
  let best: { amount: number; partner: string } | null = null;
  for (const t of list) {
    if (t.kind !== a.kind || t.country !== a.country) continue;
    if (t.cityId && t.cityId !== a.cityId) continue;
    if (t.hsPrefix && !hs.startsWith(t.hsPrefix)) continue;
    if (t.validUntil && t.validUntil < now) continue;
    if (t.currency !== a.currency && (!a.rates[t.currency] || !a.rates[a.currency])) continue;
    const units = t.unit === "TON" ? a.tons : t.unit === "TEU" ? a.teus : t.unit === "TON_DAY" ? (a.tons ? a.tons * a.days : null) : t.unit === "TEU_DAY" ? (a.teus ? a.teus * a.days : null) : 1;
    if (!units) continue;
    const own = (v: number) => convert(v, t.currency, a.currency, a.rates);
    const amount = Math.max(t.unit === "PCT" ? (a.value * t.price) / 100 : own(t.price * units), t.minPrice ? own(t.minPrice) : 0);
    if (!best || amount < best.amount) best = { amount, partner: t.partner };
  }
  return best;
}

export type PartnerRow = { kind: PartnerKind; country: string; cityId: string | null; hsPrefix: string | null; unit: PartnerUnit; price: number; minPrice: number | null; currency: string; validUntil: Date | null; note: string | null };
type Known = { countries: readonly string[]; currencies: readonly string[]; city: (country: string, name: string) => string | null };

/** One price from a form or a CSV line; a string is the name of the wrong field. */
export function readPartnerRow(f: Record<string, string>, k: Known): PartnerRow | string {
  const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
  const kind = f.kind?.trim().toUpperCase() as PartnerKind;
  if (!(kind in PARTNER_KINDS)) return "kind";
  const country = f.country?.trim().toUpperCase();
  if (!k.countries.includes(country)) return "country";
  const unit = f.unit?.trim().toUpperCase() as PartnerUnit;
  if (!(PARTNER_KINDS[kind] as readonly string[]).includes(unit)) return "unit";
  const price = num(f.price ?? "");
  if (!f.price?.trim() || !(price >= 0) || price > 1e9 || (unit === "PCT" && price > 100)) return "price";
  const currency = f.currency?.trim().toUpperCase();
  if (!k.currencies.includes(currency)) return "currency";
  const minPrice = f.minPrice?.trim() ? num(f.minPrice) : null;
  if (minPrice != null && !(minPrice >= 0 && minPrice <= 1e9)) return "minPrice";
  const cityId = f.city?.trim() ? k.city(country, f.city.trim()) : null;
  if (f.city?.trim() && !cityId) return "city";
  const hsPrefix = (f.hsPrefix ?? "").replace(/\D/g, "") || null;
  if (hsPrefix && (hsPrefix.length < 2 || hsPrefix.length > 10)) return "hsPrefix";
  const validUntil = f.validUntil?.trim() ? new Date(`${f.validUntil.trim()}T23:59:59Z`) : null;
  if (validUntil && Number.isNaN(validUntil.getTime())) return "validUntil";
  return { kind, country, cityId, hsPrefix, unit, price, minPrice, currency, validUntil, note: f.note?.trim().slice(0, 300) || null };
}

export const PARTNER_CSV = ["kind", "country", "city", "hsPrefix", "unit", "price", "currency", "minPrice", "validUntil", "note"] as const;
export function readPartnerCsv(text: string, k: Known): { rows: PartnerRow[]; errors: string[] } {
  const rows: PartnerRow[] = [], errors: string[] = [];
  text.replace(/^\uFEFF/, "").split(/\r?\n/).slice(0, 1001).forEach((line, i) => {
    if (!line.trim() || (i === 0 && /^"?kind/i.test(line))) return;
    const c = line.split(/[;\t]/).map((x) => x.trim().replace(/^"|"$/g, ""));
    const r = readPartnerRow(Object.fromEntries(PARTNER_CSV.map((h, j) => [h, c[j] ?? ""])), k);
    if (typeof r === "string") errors.push(`${i + 1}: ${r}`);
    else rows.push(r);
  });
  return { rows, errors };
}
