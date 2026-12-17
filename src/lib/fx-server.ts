import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { after, connection } from "next/server";
import { db } from "@/lib/db";
import { FX_COOKIE, localeCurrency, type Fx } from "@/lib/fx";
import { isCrypto } from "@/lib/crypto-assets";
import { cryptoStale, refreshCryptoIfStale } from "@/lib/crypto-rates";

/** Rates, conversion costs and the buyer's display currency (cookie, else the page language's currency). */
export const getFx = cache(async (lang: string): Promise<Fx> => {
  await connection();
  const [rows, jar] = await Promise.all([db.currencyRate.findMany(), cookies()]);
  const chosen = jar.get(FX_COOKIE)?.value;
  const rates = Object.fromEntries(rows.map((r) => [r.quote, Number(r.perUsd)]));
  const pick = chosen && rates[chosen] ? chosen : localeCurrency(lang);
  // Coin rates are refreshed from the exchange every 15 minutes, after the page has been sent.
  const lastCrypto = rows.filter((r) => isCrypto(r.quote)).reduce<Date | null>((m, r) => (!m || r.updatedAt > m ? r.updatedAt : m), null);
  if (cryptoStale(lastCrypto)) after(() => refreshCryptoIfStale(db, lastCrypto).catch(() => null));
  return {
    rates,
    spreads: Object.fromEntries(rows.map((r) => [r.quote, Number(r.spreadPct)])),
    display: rates[pick] ? pick : "USD",
    updatedAt: rows.reduce<Date | null>((m, r) => (!m || r.updatedAt > m ? r.updatedAt : m), null),
  };
});

export { refreshFx, type FxRefresh } from "@/lib/fx-refresh";
