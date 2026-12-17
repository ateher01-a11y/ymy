/**
 * Cryptocurrencies the platform shows prices in and accepts in payment. Rates come from a crypto exchange
 * (lib/crypto-rates), stored per 1 USD like fiat currencies, so every conversion works the same way.
 */
export const CRYPTO = ["USDT", "USDC", "BTC", "ETH", "TON", "SOL", "TRX", "BNB"] as const;
export type Crypto = (typeof CRYPTO)[number];

export function isCrypto(code: string): code is Crypto {
  return (CRYPTO as readonly string[]).includes(code);
}

/** Starting conversion cost per coin, percent: exchange fee, spread and network fee on an average payment. */
export const CRYPTO_SPREADS: Record<Crypto, number> = { USDT: 0.5, USDC: 0.5, BTC: 1.0, ETH: 1.0, TON: 1.5, SOL: 1.2, TRX: 1.2, BNB: 1.2 };

/** Decimals worth showing for an amount in the coin. */
export function cryptoDecimals(code: string, value: number) {
  if (code === "USDT" || code === "USDC") return value < 10 ? 2 : value < 1000 ? 2 : 0;
  if (value >= 1000) return 0;
  if (value >= 1) return code === "BTC" ? 4 : 2;
  return code === "BTC" ? 6 : code === "ETH" || code === "BNB" ? 5 : 3;
}

/** What the buyer can pay with: a coin on a network. The coin's rate gives the amount to send. */
export const PAY_ASSETS = [
  { id: "USDT-TRC20", coin: "USDT", network: "TRON (TRC-20)" },
  { id: "USDT-ERC20", coin: "USDT", network: "Ethereum (ERC-20)" },
  { id: "USDT-TON", coin: "USDT", network: "TON" },
  { id: "USDC-ERC20", coin: "USDC", network: "Ethereum (ERC-20)" },
  { id: "USDC-SOL", coin: "USDC", network: "Solana (SPL)" },
  { id: "BTC", coin: "BTC", network: "Bitcoin" },
  { id: "ETH", coin: "ETH", network: "Ethereum" },
  { id: "TON", coin: "TON", network: "TON" },
] as const;
export type PayAsset = (typeof PAY_ASSETS)[number];
/** How long the coin amount of an invoice holds before the rate is quoted again. */
export const QUOTE_MINUTES = 30;

/** Decimals of an invoice amount in the coin; rounded up so the seller is never short. */
const PAY_DECIMALS: Record<string, number> = { USDT: 2, USDC: 2, BTC: 8, ETH: 6, TON: 4, SOL: 5, TRX: 2, BNB: 6 };
export function coinAmount(value: number, coin: string) {
  const f = 10 ** (PAY_DECIMALS[coin] ?? 6);
  return Math.ceil(value * f - 1e-9) / f;
}

/** A coin rate older than this is not used for an invoice (stablecoins track the dollar and are exempt). */
export const QUOTE_MAX_RATE_AGE_MS = 60 * 60_000;
