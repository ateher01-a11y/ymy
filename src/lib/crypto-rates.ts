import type { PrismaClient } from "@prisma/client";
import { CRYPTO, CRYPTO_SPREADS, type Crypto } from "./crypto-assets";

/**
 * Crypto rates from exchanges, per 1 USD, tried in order:
 * - Coinbase exchange rates (one call, every coin per USD);
 * - Binance spot tickers (coin/USDT, USDT taken as 1 USD; Binance refuses US servers, hence second);
 * - Kraken spot tickers (coin/USD; no BNB there).
 * CRYPTO_API_URL overrides the first (tests, a paid feed in Coinbase format).
 */
type Source = { id: string; url: string; parse: (j: unknown) => Partial<Record<Crypto, number>> | null };

const BINANCE_SYMBOLS = CRYPTO.filter((c) => c !== "USDT").map((c) => `${c}USDT`);
const KRAKEN: Partial<Record<Crypto, string>> = { BTC: "XBTUSD", ETH: "ETHUSD", USDT: "USDTZUSD", USDC: "USDCUSD", SOL: "SOLUSD", TON: "TONUSD", TRX: "TRXUSD" };

const coinbase = (j: unknown) => {
  const r = (j as { data?: { rates?: Record<string, string> } }).data?.rates;
  if (!r) return null;
  const out: Partial<Record<Crypto, number>> = {};
  for (const c of CRYPTO) if (Number(r[c]) > 0) out[c] = Number(r[c]);
  return out;
};

const SOURCES: Source[] = [
  { id: "Coinbase", url: "https://api.coinbase.com/v2/exchange-rates?currency=USD", parse: coinbase },
  {
    id: "Binance",
    url: `https://api.binance.com/api/v3/ticker/price?symbols=${encodeURIComponent(JSON.stringify(BINANCE_SYMBOLS))}`,
    parse: (j) => {
      if (!Array.isArray(j)) return null;
      const out: Partial<Record<Crypto, number>> = { USDT: 1 };
      for (const t of j as { symbol: string; price: string }[]) {
        const c = t.symbol.replace(/USDT$/, "") as Crypto;
        if ((CRYPTO as readonly string[]).includes(c) && Number(t.price) > 0) out[c] = 1 / Number(t.price);
      }
      return out;
    },
  },
  {
    id: "Kraken",
    url: `https://api.kraken.com/0/public/Ticker?pair=${Object.values(KRAKEN).join(",")}`,
    parse: (j) => {
      const r = (j as { result?: Record<string, { c?: string[] }> }).result;
      if (!r) return null;
      const out: Partial<Record<Crypto, number>> = {};
      for (const [coin, pair] of Object.entries(KRAKEN) as [Crypto, string][]) {
        const base = pair.replace(/Z?USD$/, "");
        const key = Object.keys(r).find((k) => k === pair || k === `X${base}ZUSD` || k.replace(/^X/, "").startsWith(base));
        const price = key ? Number(r[key].c?.[0]) : 0;
        if (price > 0) out[coin] = 1 / price;
      }
      return out;
    },
  },
];

export type CryptoRefresh = { ok: boolean; source?: string; updated: number; missing: string[]; error?: string };

/** Pulls coin rates from the first exchange that answers and stores them (keeps the admin's conversion costs). */
export async function refreshCrypto(db: PrismaClient, fetchImpl: typeof fetch = fetch): Promise<CryptoRefresh> {
  const sources = process.env.CRYPTO_API_URL ? [{ id: "custom", url: process.env.CRYPTO_API_URL, parse: coinbase }, ...SOURCES] : SOURCES;
  let lastError = "";
  for (const s of sources) {
    try {
      const res = await fetchImpl(s.url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!res.ok) { lastError = `${s.id}: HTTP ${res.status}`; continue; }
      const rates = s.parse(await res.json());
      if (!rates || !(Number(rates.BTC) > 0)) { lastError = `${s.id}: bad answer`; continue; }
      const missing: string[] = [];
      let updated = 0;
      for (const c of CRYPTO) {
        const v = Number(rates[c]);
        if (!(v > 0)) { missing.push(c); continue; }
        await db.currencyRate.upsert({
          where: { quote: c },
          create: { quote: c, perUsd: v, spreadPct: CRYPTO_SPREADS[c], source: s.id },
          update: { perUsd: v, source: s.id },
        });
        updated++;
      }
      return { ok: true, source: s.id, updated, missing };
    } catch (e) {
      lastError = `${s.id}: ${(e as Error).message}`;
    }
  }
  return { ok: false, updated: 0, missing: [], error: lastError };
}

/** Crypto moves by the minute: rates older than this are refreshed after the page is sent. */
export const CRYPTO_MAX_AGE_MS = 15 * 60_000;
/** After a failed refresh, wait this long before asking the exchanges again. */
const RETRY_MS = 5 * 60_000;
let inFlight: Promise<CryptoRefresh> | null = null;
let failedAt = 0;

export function cryptoStale(lastUpdated: Date | null | undefined, now = Date.now()) {
  return !lastUpdated || now - lastUpdated.getTime() >= CRYPTO_MAX_AGE_MS;
}

/**
 * Refreshes coin rates when the newest is stale: one refresh at a time per server instance, and no new
 * attempt for 5 minutes after the exchanges failed. `lastUpdated` saves a query when the caller has the rows.
 */
export async function refreshCryptoIfStale(db: PrismaClient, lastUpdated?: Date | null) {
  if (lastUpdated === undefined) {
    const last = await db.currencyRate.findFirst({ where: { quote: { in: [...CRYPTO] } }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true } });
    lastUpdated = last?.updatedAt ?? null;
  }
  if (!cryptoStale(lastUpdated) || Date.now() - failedAt < RETRY_MS) return null;
  if (inFlight) return inFlight;
  inFlight = refreshCrypto(db)
    .then((r) => { if (!r.ok) failedAt = Date.now(); return r; })
    .finally(() => (inFlight = null));
  return inFlight;
}

/** Stablecoins track the dollar: 1 USD each until an exchange answers, so prices in them never go missing. */
export async function seedStablecoins(db: PrismaClient) {
  let n = 0;
  for (const c of ["USDT", "USDC"] as const) {
    const has = await db.currencyRate.findUnique({ where: { quote: c } });
    if (!has) { await db.currencyRate.create({ data: { quote: c, perUsd: 1, spreadPct: CRYPTO_SPREADS[c], source: "1:1 USD" } }); n++; }
  }
  return n;
}
