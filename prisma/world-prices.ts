import type { PrismaClient } from "@prisma/client";
import { compareWorld, statsOf, type BenchStats } from "../src/lib/commodities";

/**
 * Demo catalog only (companies with regScheme DEMO), once: prices of exchange-traded goods were invented before
 * world prices were loaded, so they are moved to the world level ±12% (fixed per product), keeping tier ratios.
 */
export async function applyDemoWorldPrices(db: PrismaClient) {
  if (await db.commodityImport.findUnique({ where: { id: "DEMO_ALIGN" } })) return 0;
  const rows = await db.commodityPrice.findMany({ orderBy: { month: "asc" } });
  if (!rows.length) return 0;
  const by = new Map<string, { month: string; usd: number }[]>();
  for (const r of rows) by.set(r.code, [...(by.get(r.code) ?? []), { month: r.month, usd: Number(r.usd) }]);
  const stats = new Map<string, BenchStats>([...by].flatMap(([c, s]) => { const st = statsOf(c, s); return st ? [[c, st] as const] : []; }));
  const rates = Object.fromEntries((await db.currencyRate.findMany()).map((r) => [r.quote, Number(r.perUsd)]));
  rates.USD = 1;
  const products = await db.product.findMany({ where: { company: { regScheme: "DEMO" }, hsCode: { not: null } }, include: { priceTiers: true } });
  let n = 0;
  for (const p of products) {
    if (!p.priceTiers.length || (p.currency !== "USD" && !rates[p.currency])) continue;
    const best = Math.min(...p.priceTiers.map((t) => Number(t.price)));
    const w = compareWorld(p, best, stats, rates);
    if (!w) continue;
    let h = 0;
    for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const factor = 0.88 + ((h % 1000) / 1000) * 0.27; // 0.88 … 1.15
    const scale = factor / (1 + w.diffPct / 100); // the product price over the benchmark becomes `factor`
    await db.$transaction(p.priceTiers.map((t) => db.priceTier.update({ where: { id: t.id }, data: { price: Math.round(Number(t.price) * scale * 100) / 100 } })));
    n++;
  }
  await db.commodityImport.create({ data: { id: "DEMO_ALIGN", status: "OK", series: n, note: "demo prices moved to world level" } });
  return n;
}
