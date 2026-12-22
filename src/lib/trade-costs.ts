import { convert, type Rates } from "@/lib/money";

/**
 * Cargo insurance and bank charges of a foreign-trade deal, added to the landed price.
 *
 * The numbers are starting estimates from published bank trade-finance tariffs and insurers'
 * guides (typical ranges, not quotes); the operator edits them in Admin → Settings.
 */

// ---------- Cargo insurance ----------

/** Premium in % of the insured value, all-risks cover (Institute Cargo Clauses A), by transport mode. */
export const INSURANCE_RATES: Record<string, number> = { SEA: 0.2, RAIL: 0.15, ROAD: 0.15, AIR: 0.1, MULTIMODAL: 0.2 };
/** Insured value: goods + freight + 10% expected profit, the usual CIF / CIP rule. */
export const INSURED_SHARE = 1.1;
/** Minimal premium per shipment, in USD. */
export const INSURANCE_MIN_USD = 50;
/** Terms where the seller must insure the goods for the buyer (insurance is inside the price). */
export const SELLER_INSURES = ["CIF", "CIP"];

export type InsuranceQuote = { premium: number; insured: number; ratePct: number; minimum: boolean; bySeller: boolean };

export function insuranceFor(o: { goods: number; freight: number; currency: string; mode?: string | null; incoterm?: string | null; rates: Rates; ratePct?: number }): InsuranceQuote {
  const ratePct = o.ratePct ?? INSURANCE_RATES[o.mode ?? "MULTIMODAL"] ?? INSURANCE_RATES.MULTIMODAL;
  const insured = (o.goods + o.freight) * INSURED_SHARE;
  const min = convert(INSURANCE_MIN_USD, "USD", o.currency, o.rates);
  const premium = Math.max((insured * ratePct) / 100, min);
  return { premium: round2(premium), insured: round2(insured), ratePct, minimum: premium === min, bySeller: SELLER_INSURES.includes(o.incoterm ?? "") };
}

// ---------- Bank services ----------

/** Kinds of bank services in a trade deal. Each fee: % of the amount, with a minimum / maximum in USD. */
export type BankService = {
  id: string;
  pct: number; // % of the amount (per quarter when perQuarter)
  minUsd?: number;
  maxUsd?: number;
  flatUsd?: number; // fixed part, e.g. correspondent bank charge
  perQuarter?: boolean; // L/C and guarantees are charged per started quarter of validity
  perYear?: boolean; // financing: annual interest for the days of deferral
  crossBorder?: boolean; // only for payments between countries
};

export const BANK_SERVICES: Record<string, BankService> = {
  transfer: { id: "transfer", pct: 0.15, minUsd: 30, maxUsd: 300, crossBorder: true }, // SWIFT payment
  correspondent: { id: "correspondent", pct: 0, flatUsd: 35, crossBorder: true }, // intermediary bank charge (OUR)
  currencyControl: { id: "currencyControl", pct: 0.1, minUsd: 10, crossBorder: true }, // contract registration and control
  escrow: { id: "escrow", pct: 0.5, minUsd: 20 }, // safe deal / escrow account
  lcIssuance: { id: "lcIssuance", pct: 0.2, minUsd: 100, perQuarter: true }, // buyer's bank opens the L/C
  lcAdvising: { id: "lcAdvising", pct: 0.05, minUsd: 75 }, // seller's bank advises it
  lcConfirmation: { id: "lcConfirmation", pct: 0.3, minUsd: 150, perQuarter: true }, // second bank guarantees payment
  lcDocuments: { id: "lcDocuments", pct: 0.15, minUsd: 100 }, // checking documents and paying
  collection: { id: "collection", pct: 0.15, minUsd: 50, maxUsd: 500 }, // documents against payment / acceptance
  advanceGuarantee: { id: "advanceGuarantee", pct: 0.5, minUsd: 150, perQuarter: true }, // guarantee for the buyer's prepayment
  performanceGuarantee: { id: "performanceGuarantee", pct: 0.5, minUsd: 150, perQuarter: true }, // 10% of the contract usually
  deferredFinance: { id: "deferredFinance", pct: 10, perYear: true }, // financing of deferred payment / factoring
};

/** Which services each payment method uses. */
export const METHOD_SERVICES: Record<string, string[]> = {
  BANK_TRANSFER: ["transfer", "correspondent", "currencyControl"],
  SAFE_DEAL: ["escrow", "transfer", "correspondent", "currencyControl"],
  LC: ["lcIssuance", "lcAdvising", "lcConfirmation", "lcDocuments", "transfer", "currencyControl"],
  COLLECTION: ["collection", "transfer", "correspondent", "currencyControl"],
  DEFERRED: ["deferredFinance", "transfer", "correspondent", "currencyControl"],
  CARD_ON_DELIVERY: [],
  CASH: [],
};

/** Services a buyer or seller can add on top of the payment method. */
export const OPTIONAL_SERVICES = ["advanceGuarantee", "performanceGuarantee"];

export type BankFee = { id: string; amount: number };

/**
 * Bank charges for a payment method and amount. crossBorder: buyer and seller are in different countries.
 * days: validity of an L/C or guarantee, or the deferral period (default 90).
 */
export function bankFeesFor(o: {
  method: string | null | undefined;
  amount: number;
  currency: string;
  rates: Rates;
  crossBorder: boolean;
  days?: number;
  extras?: string[];
  services?: Record<string, BankService>;
}): { fees: BankFee[]; total: number } {
  const table = o.services ?? BANK_SERVICES;
  const ids = [...(METHOD_SERVICES[o.method ?? "BANK_TRANSFER"] ?? METHOD_SERVICES.BANK_TRANSFER), ...(o.extras ?? [])];
  const days = o.days ?? 90;
  const usd = (v: number) => convert(v, "USD", o.currency, o.rates);
  const fees: BankFee[] = [];
  for (const id of ids) {
    const s = table[id];
    if (!s || (s.crossBorder && !o.crossBorder)) continue;
    // A performance guarantee usually covers 10% of the contract.
    const base = id === "performanceGuarantee" ? o.amount * 0.1 : o.amount;
    let v = (base * s.pct) / 100;
    if (s.perQuarter) v *= Math.max(1, Math.ceil(days / 90));
    if (s.perYear) v = (base * s.pct * days) / 365 / 100;
    if (s.minUsd != null) v = Math.max(v, usd(s.minUsd));
    if (s.maxUsd != null) v = Math.min(v, usd(s.maxUsd));
    if (s.flatUsd) v += usd(s.flatUsd);
    if (v > 0) fees.push({ id, amount: round2(v) });
  }
  return { fees, total: round2(fees.reduce((a, f) => a + f.amount, 0)) };
}

/** Admin overrides of the default tables, stored as JSON in PlatformSetting. */
export function mergeServices(json: string | null | undefined): Record<string, BankService> {
  if (!json) return BANK_SERVICES;
  try {
    const over = JSON.parse(json) as Record<string, Partial<BankService>>;
    return Object.fromEntries(Object.entries(BANK_SERVICES).map(([k, v]) => [k, { ...v, ...(over[k] ?? {}), id: k }]));
  } catch {
    return BANK_SERVICES;
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;
