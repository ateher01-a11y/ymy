import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { dutyFor, territoryOf, type TariffData } from "@/lib/duties";

/** All tariff lines of a customs territory (about 5 000), once per request. */
export const getTariffData = cache(async (territory: string): Promise<TariffData> => {
  const imp = await db.tariffImport.findUnique({ where: { territory } });
  if (!imp) return null;
  if (imp.status !== "OK") return { year: imp.year, status: imp.status, lines: [] };
  const lines = await db.tariffLine.findMany({ where: { territory } });
  return { year: imp.year, status: "OK", lines: lines.map((l) => ({ hs6: l.hs6, ratePct: Number(l.ratePct), specific: l.specific })) };
});

export async function getDuty(importer: string, exporter: string, hs: string | null | undefined) {
  return dutyFor(importer, exporter, hs, await getTariffData(territoryOf(importer)));
}
