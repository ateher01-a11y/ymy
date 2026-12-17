/**
 * World Bank "Pink Sheet" loader: monthly world commodity prices (CMO-Historical-Data-Monthly.xlsx).
 * The file's address changes every year, so it is found on the Commodity Markets page first.
 * The workbook is read without dependencies: a zip directory walk plus raw inflate.
 */
import { sheetRows, unzip } from "./xlsx";
import type { PrismaClient } from "@prisma/client";
import { BENCH_BY_WB } from "./commodities";
import snapshot from "../data/pink-snapshot.json";

export const PINK_PAGE = "https://www.worldbank.org/en/research/commodity-markets";
const FILE_RE = /https?:\/\/[^"'\s]+CMO-Historical-Data-Monthly\.xlsx/i;
/** Months kept per series: two years are enough for the 12-month average and the year-ago price. */
const KEEP_MONTHS = 25;

export type PinkData = { updated: string | null; series: Record<string, Record<string, number>> };

/** Monthly prices of the "Monthly Prices" sheet: header row of commodity names, then "2026M11" rows. */
export function parsePinkSheet(buf: Buffer): PinkData {
  const rows = sheetRows(unzip(buf), "Monthly Prices");
  const head = rows.find((r) => Object.values(r).some((v) => /Crude oil/i.test(v)));
  if (!head) throw new Error("header row not found");
  const updated = rows.map((r) => /Updated on (.+)/i.exec(r.A ?? "")?.[1]).find(Boolean) ?? null;
  const series: PinkData["series"] = {};
  const data = rows.filter((r) => /^\d{4}M\d{2}$/.test(r.A ?? "")).slice(-KEEP_MONTHS);
  for (const [col, name] of Object.entries(head)) {
    if (col === "A" || !name.trim()) continue;
    const key = name.replace(/\*/g, "").trim();
    const s: Record<string, number> = {};
    for (const r of data) {
      const v = Number(r[col]);
      if (r[col] && Number.isFinite(v)) s[`${r.A.slice(0, 4)}-${r.A.slice(5, 7)}`] = v;
    }
    if (Object.keys(s).length) series[key] = s;
  }
  return { updated, series };
}

export type PinkResult = { ok: boolean; series: number; lastMonth?: string; source?: string; error?: string };

/** Stores the benchmarks the platform uses (BENCHMARKS) from parsed data. */
async function store(db: PrismaClient, data: PinkData, status: "OK" | "SNAPSHOT", note: string): Promise<PinkResult> {
  let n = 0;
  let lastMonth = "";
  for (const [name, s] of Object.entries(data.series)) {
    const b = BENCH_BY_WB.get(name.toLowerCase());
    if (!b) continue;
    const rows = Object.entries(s).map(([month, usd]) => ({ code: b.code, month, usd }));
    if (!rows.length) continue;
    await db.$transaction([
      db.commodityPrice.deleteMany({ where: { code: b.code, month: { in: rows.map((r) => r.month) } } }),
      db.commodityPrice.createMany({ data: rows }),
    ]);
    n++;
    for (const r of rows) if (r.month > lastMonth) lastMonth = r.month;
  }
  if (!n) throw new Error("no known commodities in the file");
  await db.commodityImport.upsert({
    where: { id: "WB_PINK" },
    create: { id: "WB_PINK", status, lastMonth, series: n, note, fetchedAt: new Date() },
    update: { status, lastMonth, series: n, note, fetchedAt: new Date() },
  });
  return { ok: true, series: n, lastMonth, source: note };
}

/**
 * Finds the current monthly file on the World Bank page and loads it. PINK_SHEET_URL points straight at a file
 * (a mirror); PINK_PAGE_URL replaces the page (tests). On failure the previous prices stay and the import is marked ERROR.
 */
export async function refreshPinkSheet(db: PrismaClient, fetchImpl: typeof fetch = fetch): Promise<PinkResult> {
  try {
    let url = process.env.PINK_SHEET_URL;
    if (!url) {
      const page = await fetchImpl(process.env.PINK_PAGE_URL ?? PINK_PAGE, { cache: "no-store", signal: AbortSignal.timeout(20000) });
      if (!page.ok) throw new Error(`page HTTP ${page.status}`);
      url = FILE_RE.exec(await page.text())?.[0];
      if (!url) throw new Error("monthly file link not found on the page");
    }
    const res = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`file HTTP ${res.status}`);
    const data = parsePinkSheet(Buffer.from(await res.arrayBuffer()));
    return await store(db, data, "OK", `World Bank Pink Sheet${data.updated ? `, ${data.updated}` : ""}`);
  } catch (e) {
    const error = (e as Error).message;
    await db.commodityImport.upsert({
      where: { id: "WB_PINK" },
      create: { id: "WB_PINK", status: "ERROR", note: error },
      update: { status: "ERROR", note: error, fetchedAt: new Date() },
    });
    return { ok: false, series: 0, error };
  }
}

/** Loads the bundled snapshot (Pink Sheet of 2026-12-02) when there are no prices at all. */
export async function applyPinkSnapshot(db: PrismaClient) {
  if ((await db.commodityPrice.count()) > 0) return 0;
  const r = await store(db, snapshot as PinkData, "SNAPSHOT", `World Bank Pink Sheet, ${snapshot.updated} (snapshot)`);
  return r.series;
}
