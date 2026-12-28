/**
 * Prices in the buyer's currency. The market rate comes from currency pairs on the forex market (per 1 USD, refreshed
 * daily); on top of it a cross-border payment pays a conversion cost on each side (bank spread, currency control,
 * the real settlement rate of foreign trade, e.g. for RUB) and a transfer fee. Seller prices stay in the seller's
 * currency; the buyer sees an estimate in theirs.
 */
import { convert, type Rates } from "@/lib/money";
import { CRYPTO, CRYPTO_SPREADS } from "@/lib/crypto-assets";

export const FX_COOKIE = "ymy_cur";
/** Fiat currencies refreshed daily from forex rates. */
export const FIAT_CURRENCIES = ["USD", "EUR", "RUB", "CNY", "TRY", "AED", "INR", "GBP", "JPY", "KRW", "KZT", "BYN", "BRL", "SAR"] as const;
/** Everything a buyer can see prices in: fiat, then cryptocurrencies (rates from a crypto exchange, every 15 minutes). */
export const DISPLAY_CURRENCIES = [...FIAT_CURRENCIES, ...CRYPTO] as const;
/** Bank transfer of a cross-border payment, percent, on top of both conversions. */
export const TRANSFER_PCT = 0.15;
/** Starting conversion costs for currencies without a stored value, percent. */
export const DEFAULT_SPREADS: Record<string, number> = { USD: 0.1, EUR: 0.2, GBP: 0.2, JPY: 0.3, AED: 0.3, SAR: 0.3, CNY: 0.6, KRW: 0.6, INR: 0.8, TRY: 1.0, BRL: 1.0, KZT: 1.5, RUB: 3.0, BYN: 3.0, ...CRYPTO_SPREADS };

export type Fx = { rates: Rates; spreads: Record<string, number>; display: string; updatedAt: Date | null };

/** Default display currency for a page language when the buyer hasn't chosen one. */
export function localeCurrency(lang: string) {
  return ({ ru: "RUB", zh: "CNY", tr: "TRY", ar: "AED", de: "EUR", es: "EUR", it: "EUR", fr: "EUR", pt: "EUR" } as Record<string, string>)[lang] ?? "USD";
}

/** Cost of paying `from` with money in `to`, percent: both conversions plus the transfer; 0 in the same currency. */
export function pairCostPct(from: string, to: string, fx: Pick<Fx, "spreads">) {
  if (from === to) return 0;
  const s = (c: string) => fx.spreads[c] ?? DEFAULT_SPREADS[c] ?? 1;
  return s(from) + s(to) + TRANSFER_PCT;
}

/** Amount in the buyer's currency: market conversion plus the pair's cost. */
export function inDisplay(amount: number, from: string, fx: Fx) {
  const market = convert(amount, from, fx.display, fx.rates);
  const costPct = pairCostPct(from, fx.display, fx);
  return { value: market * (1 + costPct / 100), market, costPct, currency: fx.display };
}

/** "1 EUR = 97.10 RUB" market rate of a pair, from rates per USD. */
export function pairRate(from: string, to: string, rates: Rates) {
  return convert(1, from, to, rates);
}
