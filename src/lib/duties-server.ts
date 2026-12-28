import "server-only";
import { cache } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { UNIONS, dutyFor, territoryOf, type LiveSet, type TariffData } from "@/lib/duties";
import { OFFICIAL, hsKey, type Leaf } from "@/lib/tariff-live";

/**
 * All WITS tariff lines of a customs territory (about 5 000): once per request, and from the data cache across
 * requests (the tariffs are reloaded by a script a few times a year), so prerendering HS pages that show the
 * duties of nine importers doesn't read 45 000 rows per page.
 */
const witsData = cache((territory: string) => cachedWits(territory));

async function cachedWits(territory: string): Promise<TariffData> {
  "use cache";
  cacheLife("hours");
  cacheTag("tariffs");
  const imp = await db.tariffImport.findUnique({ where: { territory } });
  if (!imp) return null;
  if (imp.status !== "OK") return { year: imp.year, status: imp.status, lines: [] };
  const lines = await db.tariffLine.findMany({ where: { territory } });
  return { year: imp.year, status: "OK", lines: lines.map((l) => ({ hs6: l.hs6, ratePct: Number(l.ratePct), specific: l.specific })) };
}

/** Official tariff lines for a list of HS keys ("7208,730411"). */
const liveData = cache(async (territory: string, keys: string): Promise<LiveSet[]> => {
  const t = UNIONS.EAEU.includes(territory) ? "EAEU" : territory;
  if (!keys || !OFFICIAL.includes(t)) return [];
  const list = keys.split(",");
  const rows = await db.tariffMeasure.findMany({ where: { territory: t, status: "OK", OR: [{ hs: { in: list } }, ...list.filter((k) => k.length === 4).map((k) => ({ hs: { startsWith: k } }))] } });
  return rows.map((r) => ({ hs: r.hs, asOf: r.fetchedAt.toISOString().slice(0, 10), leaves: r.leaves as unknown as Leaf[] }));
});

/** Tariff of a customs territory for the products' HS codes: WITS for everything, the official tariff where loaded. */
export async function getTariffData(territory: string, codes: (string | null | undefined)[]): Promise<TariffData> {
  const keys = [...new Set(codes.map(hsKey).filter((k): k is string => !!k))].sort().join(",");
  const [wits, live] = await Promise.all([witsData(territory), liveData(territory, keys)]);
  if (!live.length) return wits;
  return { ...(wits ?? { year: null, status: "NODATA", lines: [] }), live };
}

export async function getDuty(importer: string, exporter: string, hs: string | null | undefined) {
  return dutyFor(importer, exporter, hs, await getTariffData(territoryOf(importer), [hs]));
}
