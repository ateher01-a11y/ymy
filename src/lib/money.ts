import { cryptoDecimals, isCrypto } from "@/lib/crypto-assets";
import type { Prisma } from "@prisma/client";

type Num = number | string | Prisma.Decimal;

/** Rates are "units of currency per 1 USD". */
export type Rates = Record<string, number>;

export function convert(amount: Num, from: string, to: string, rates: Rates): number {
  const value = Number(amount);
  if (from === to) return value;
  const fromRate = rates[from];
  const toRate = rates[to];
  if (!fromRate || !toRate) return value;
  return (value / fromRate) * toRate;
}

/** For decisions about money (limits, approvals, budgets): null when a rate is missing, so an unknown amount is never taken for a known one. */
export function convertKnown(amount: Num, from: string, to: string, rates: Rates): number | null {
  const value = Number(amount);
  if (!Number.isFinite(value)) return null;
  if (from === to) return value;
  return rates[from] > 0 && rates[to] > 0 ? (value / rates[from]) * rates[to] : null;
}

export function formatMoney(amount: Num, currency: string, locale: string): string {
  const value = Number(amount);
  // Crypto codes are not ISO 4217 (USDT has four letters): number, then the code.
  if (isCrypto(currency)) return `${new Intl.NumberFormat(locale, { maximumFractionDigits: cryptoDecimals(currency, Math.abs(value)) }).format(value)} ${currency}`;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: value < 10 ? 2 : 0,
  }).format(value);
}

export function formatNumber(amount: Num, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Number(amount));
}

export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
