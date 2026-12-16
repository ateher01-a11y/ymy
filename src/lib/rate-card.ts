import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { effectiveRates, normalizeCard, type RateCard } from "@/lib/rates";

export type ActiveCard = { base: RateCard; scenario: string; card: RateCard; updatedAt: Date | null };

/** The stored test rate card (or the defaults) with the active scenario applied; loaded once per request. */
export const getRateCard = cache(async (): Promise<ActiveCard> => {
  await connection();
  const row = await db.freightRateCard.findUnique({ where: { id: "default" } });
  const base = normalizeCard(row?.rates);
  const scenario = row?.scenario ?? "normal";
  return { base, scenario, card: effectiveRates(base, scenario), updatedAt: row?.updatedAt ?? null };
});
