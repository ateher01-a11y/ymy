import type { PrismaClient } from "@prisma/client";
import { DEFAULT_SPREADS, FIAT_CURRENCIES } from "./fx";
import { isCrypto } from "./crypto-assets";

type Source = { id: string; url: string; parse: (j: unknown) => Record<string, number> | null };
/** Free market-rate feeds per 1 USD, tried in order. FX_API_URL overrides the first (tests, a paid feed). */
const SOURCES: Source[] = [
  { id: "open.er-api.com", url: "https://open.er-api.com/v6/latest/USD", parse: (j) => ((j as { result?: string; rates?: Record<string, number> }).result === "success" ? (j as { rates: Record<string, number> }).rates : null) },
  { id: "frankfurter (ECB)", url: "https://api.frankfurter.app/latest?from=USD", parse: (j) => { const r = (j as { rates?: Record<string, number> }).rates; return r ? { USD: 1, ...r } : null; } },
];

export type FxRefresh = { ok: boolean; source?: string; updated: number; missing: string[]; error?: string };

/** Pulls today's market rates and stores the fiat currencies (keeps manual conversion costs). */
export async function refreshFx(db: PrismaClient, fetchImpl: typeof fetch = fetch): Promise<FxRefresh> {
  const sources = process.env.FX_API_URL ? [{ ...SOURCES[0], id: "custom", url: process.env.FX_API_URL }, ...SOURCES] : SOURCES;
  let lastError = "";
  for (const s of sources) {
    try {
      const res = await fetchImpl(s.url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!res.ok) { lastError = `${s.id}: HTTP ${res.status}`; continue; }
      const rates = s.parse(await res.json());
      if (!rates || !(rates.EUR > 0)) { lastError = `${s.id}: bad answer`; continue; }
      const existing = await db.currencyRate.findMany({ select: { quote: true } });
      // Coins have their own exchange feed (lib/crypto-rates); forex feeds don't quote them or quote them stale.
      const wanted = [...new Set([...FIAT_CURRENCIES, ...existing.map((e) => e.quote)])].filter((q) => !isCrypto(q));
      const missing: string[] = [];
      let updated = 0;
      for (const q of wanted) {
        const v = q === "USD" ? 1 : Number(rates[q]);
        if (!(v > 0)) { missing.push(q); continue; }
        await db.currencyRate.upsert({
          where: { quote: q },
          create: { quote: q, perUsd: v, spreadPct: DEFAULT_SPREADS[q] ?? 1, source: s.id },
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
