import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { statsOf, type BenchStats } from "@/lib/commodities";

/** Latest world benchmark prices with their 12-month statistics, once per request. */
export const getWorldStats = cache(async () => {
  const [rows, imp] = await Promise.all([db.commodityPrice.findMany({ orderBy: { month: "asc" } }), db.commodityImport.findUnique({ where: { id: "WB_PINK" } })]);
  const by = new Map<string, { month: string; usd: number }[]>();
  for (const r of rows) {
    const s = by.get(r.code) ?? [];
    s.push({ month: r.month, usd: Number(r.usd) });
    by.set(r.code, s);
  }
  const stats = new Map<string, BenchStats>();
  for (const [code, s] of by) {
    const st = statsOf(code, s);
    if (st) stats.set(code, st);
  }
  return { stats, series: by, imp };
});

export { refreshPinkSheet, applyPinkSnapshot } from "@/lib/pink-sheet";
