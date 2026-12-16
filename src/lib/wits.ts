/**
 * WITS (World Bank) / UNCTAD TRAINS loader: the MFN import tariff of a customs territory for all HS 6-digit
 * subheadings, latest reported year. Free, no key; one call per territory (~1.7 MB). WITS_API_URL can point to a mock.
 */
import type { PrismaClient } from "@prisma/client";
import numeric from "@/data/iso-numeric.json";
import { VAT, territoryOf } from "./duties";

const NUM = numeric as Record<string, string>;
const witsCode = (territory: string) => (territory === "EU" ? "918" : NUM[territory]);

export function parseTrains(xml: string) {
  const lines: { hs6: string; ratePct: number; specific: boolean }[] = [];
  let year: number | null = null;
  const attr = (s: string, k: string) => new RegExp(`${k}="([^"]*)"`).exec(s)?.[1];
  for (const m of xml.matchAll(/<Series ([^>]*)>\s*<Obs ([^>]*)\/>/g)) {
    const hs6 = attr(m[1], "PRODUCTCODE") ?? "";
    const rate = Number(attr(m[2], "OBS_VALUE"));
    if (!/^\d{6}$/.test(hs6) || !Number.isFinite(rate)) continue;
    year ??= Number(attr(m[2], "TIME_PERIOD")) || null;
    lines.push({ hs6, ratePct: rate, specific: (attr(m[2], "NBR_NA_LINES") ?? "0") !== "0" });
  }
  return { year, lines };
}

/** Loads one territory's tariff (tries the last eight years, newest first) and stores it. */
export async function loadTariff(db: PrismaClient, territory: string, opts: { base?: string; now?: Date; fetchImpl?: typeof fetch } = {}) {
  const code = witsCode(territory);
  const base = (opts.base ?? process.env.WITS_API_URL ?? "https://wits.worldbank.org").replace(/\/$/, "");
  const f = opts.fetchImpl ?? fetch;
  const y0 = (opts.now ?? new Date()).getUTCFullYear() - 1;
  let status = "NODATA", got: ReturnType<typeof parseTrains> | null = null;
  if (code) {
    for (let y = y0; y >= y0 - 7 && !got; y--) {
      try {
        const res = await f(`${base}/API/V1/SDMX/V21/datasource/TRN/reporter/${code}/partner/000/product/all/year/${y}/datatype/reported`, { cache: "no-store", signal: AbortSignal.timeout(60000) });
        if (res.status === 404) continue;
        if (!res.ok) { status = "ERROR"; break; }
        const parsed = parseTrains(await res.text());
        if (parsed.lines.length) got = parsed;
      } catch {
        status = "ERROR";
        break;
      }
    }
  }
  if (got) {
    const lines = got.lines;
    await db.$transaction([
      db.tariffLine.deleteMany({ where: { territory } }),
      db.tariffLine.createMany({ data: lines.map((l) => ({ territory, ...l })) }),
      db.tariffImport.upsert({ where: { territory }, create: { territory, year: got.year, lines: lines.length, status: "OK" }, update: { year: got.year, lines: lines.length, status: "OK", fetchedAt: new Date() } }),
    ]);
    return { territory, status: "OK", year: got.year, lines: lines.length };
  }
  await db.tariffImport.upsert({ where: { territory }, create: { territory, status }, update: { status, fetchedAt: new Date() } });
  return { territory, status, year: null, lines: 0 };
}

/** Territories to keep loaded: the EU plus every non-EU country with a VAT entry (the countries buyers can pick). */
export function allTerritories() {
  return [...new Set(Object.keys(VAT).map(territoryOf))].sort((a, b) => (a === "RU" ? -1 : b === "RU" ? 1 : a.localeCompare(b)));
}

/** Loads up to `limit` territories never loaded, failed, or older than 180 days. */
export async function loadDueTariffs(db: PrismaClient, limit = 8, opts: Parameters<typeof loadTariff>[2] = {}) {
  const done = await db.tariffImport.findMany();
  const fresh = new Set(done.filter((d) => d.status !== "ERROR" && Date.now() - d.fetchedAt.getTime() < 180 * 864e5).map((d) => d.territory));
  const due = allTerritories().filter((t) => !fresh.has(t)).slice(0, limit);
  const out = [];
  for (const t of due) out.push(await loadTariff(db, t, opts));
  return out;
}
