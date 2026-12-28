import type { PrismaClient } from "@prisma/client";
import snapshot from "../src/data/sitc-exports.json";

/**
 * Loads the statbase.ru snapshot (UN Comtrade by SITC rev. 4 group, collected 2026-12-16) into TradeStat once.
 * Format: group name → [world export USD M, reporting countries, "ISO2usdM/yy/rank,..."] (top 5 + producer countries).
 */
export async function applyStatbaseSnapshot(db: PrismaClient) {
  if ((await db.tradeStatGroup.count({ where: { source: "STATBASE" } })) > 0) return 0;
  const data = snapshot as unknown as Record<string, [number, number, string]>;
  let n = 0;
  for (const [name, [world, countries, rows]] of Object.entries(data)) {
    const key = `SITC:${name}`;
    const stats = rows.split(",").flatMap((r) => {
      const m = /^([A-Z]{2})(\d+)\/(\d+)\/(\d+)$/.exec(r);
      return m ? [{ key, country: m[1] === "UK" ? "GB" : m[1], usdM: Number(m[2]), year: 2000 + Number(m[3]), rank: Number(m[4]) }] : [];
    });
    await db.$transaction([
      db.tradeStatGroup.create({ data: { key, label: name, source: "STATBASE", worldUsdM: world, countries, fetchedAt: new Date("2026-12-16T00:00:00Z") } }),
      db.tradeStat.createMany({ data: stats, skipDuplicates: true }),
    ]);
    n++;
  }
  return n;
}
