/**
 * World Bank "Pink Sheet" loader: monthly world commodity prices (CMO-Historical-Data-Monthly.xlsx).
 * The file's address changes every year, so it is found on the Commodity Markets page first.
 * The workbook is read without dependencies: a zip directory walk plus raw inflate.
 */
import { inflateRawSync } from "node:zlib";
import type { PrismaClient } from "@prisma/client";
import { BENCH_BY_WB } from "./commodities";
import snapshot from "../data/pink-snapshot.json";

export const PINK_PAGE = "https://www.worldbank.org/en/research/commodity-markets";
const FILE_RE = /https?:\/\/[^"'\s]+CMO-Historical-Data-Monthly\.xlsx/i;
/** Months kept per series: two years are enough for the 12-month average and the year-ago price. */
const KEEP_MONTHS = 25;

/** Entries of a zip archive by name. */
function unzip(buf: Buffer): Map<string, Buffer> {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.subarray(start, start + size);
    out.set(name, method === 0 ? data : inflateRawSync(data));
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Rows of one sheet as column letter → text. */
function sheetRows(files: Map<string, Buffer>, sheetName: string) {
  const wb = files.get("xl/workbook.xml")?.toString("utf8") ?? "";
  const rels = files.get("xl/_rels/workbook.xml.rels")?.toString("utf8") ?? "";
  const sheet = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => m[0]).find((t) => new RegExp(`name="${sheetName}"`, "i").test(t));
  const rid = sheet && /r:id="([^"]+)"/.exec(sheet)?.[1];
  const rel = rid && [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`Id="${rid}"`));
  const target = rel && /Target="([^"]+)"/.exec(rel)?.[1];
  if (!target) throw new Error(`sheet "${sheetName}" not found`);
  const xml = files.get(target.startsWith("/") ? target.slice(1) : `xl/${target}`)?.toString("utf8") ?? "";
  const ss = files.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
  const strings = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unescape([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join("")));
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
    const row: Record<string, string> = {};
    for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([^<]*)<\/v>/.exec(c[3] ?? "")?.[1] ?? /<t[^>]*>([^<]*)<\/t>/.exec(c[3] ?? "")?.[1] ?? "";
      row[c[1]] = /t="s"/.test(c[2]) ? strings[Number(v)] ?? "" : unescape(v);
    }
    return row;
  });
}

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
