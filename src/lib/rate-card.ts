import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { effectiveRates, normalizeCard, type RateCard } from "@/lib/rates";

export type ActiveCard = { base: RateCard; scenario: string; card: RateCard; updatedAt: Date | null };

/** The stored test rate card (or the defaults) with the active scenario applied; loaded once per request. */
export const getRateCard = cache(async (): Promise<ActiveCard> => {
  await connection();
  return readCard();
});

/** Cache tag of the rate card for prerendered pages; saving the card in the admin drops it. */
export const RATES_TAG = "rates";

/** The same from the data cache (hourly, and fresh after the admin saves it), for prerendered pages. */
export async function publicRateCard(): Promise<ActiveCard> {
  "use cache";
  cacheLife("hours");
  cacheTag(RATES_TAG);
  return readCard();
}

async function readCard(): Promise<ActiveCard> {
  const row = await db.freightRateCard.findUnique({ where: { id: "default" } });
  const base = normalizeCard(row?.rates);
  const scenario = row?.scenario ?? "normal";
  return { base, scenario, card: effectiveRates(base, scenario), updatedAt: row?.updatedAt ?? null };
}
