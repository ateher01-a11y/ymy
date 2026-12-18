/**
 * UN Comtrade API loader: world exports by HS heading for every reporting country, latest available year,
 * saved to TradeStat with key "HS:<heading>". Needs a free subscription key from comtradeplus.un.org
 * (COMTRADE_API_KEY; free tier: 500 calls a day, up to 100 000 records a call). One run makes a call per
 * 20 headings. COMTRADE_API_URL can point to a mock for tests.
 */
import type { PrismaClient } from "@prisma/client";
import iso3 from "@/data/iso3.json";

const ISO3 = iso3 as Record<string, string>;
const CHUNK = 20;

type Row = { reporterISO?: string; reporterCode?: number; cmdCode?: string; cmdDesc?: string; primaryValue?: number; period?: string | number; refYear?: number; flowCode?: string; partnerCode?: number };
export type RefreshResult = { ok: boolean; error?: "noKey" | "http" | "empty"; status?: number; headings: number; rows: number; calls: number };

/** Headings worth loading: the ones products on the platform use plus the mapped list. */
export async function headingsToLoad(db: PrismaClient, extra: string[]) {
  const used = await db.product.findMany({ where: { published: true, hsCode: { not: null } }, select: { hsCode: true }, distinct: ["hsCode"] });
  return [...new Set([...used.map((p) => p.hsCode!.slice(0, 4)), ...extra])].filter((h) => /^\d{4}$/.test(h)).sort();
}

export async function refreshComtrade(db: PrismaClient, headings: string[], opts: { key?: string; base?: string; now?: Date; fetchImpl?: typeof fetch } = {}): Promise<RefreshResult> {
  const key = opts.key ?? process.env.COMTRADE_API_KEY;
  if (!key) return { ok: false, error: "noKey", headings: 0, rows: 0, calls: 0 };
  const base = (opts.base ?? process.env.COMTRADE_API_URL ?? "https://comtradeapi.un.org").replace(/\/$/, "");
  const year = (opts.now ?? new Date()).getUTCFullYear();
  // Annual data arrives with a lag: ask for the last three years and keep each country's latest.
  const period = [year - 1, year - 2, year - 3].join(",");
  const f = opts.fetchImpl ?? fetch;
  let calls = 0, saved = 0, done = 0;
  for (let i = 0; i < headings.length; i += CHUNK) {
    const chunk = headings.slice(i, i + CHUNK);
    const qs = new URLSearchParams({ cmdCode: chunk.join(","), flowCode: "X", partnerCode: "0", partner2Code: "0", customsCode: "C00", motCode: "0", period, includeDesc: "true" });
    const res = await f(`${base}/data/v1/get/C/A/HS?${qs}`, { headers: { "Ocp-Apim-Subscription-Key": key, Accept: "application/json" }, cache: "no-store" });
    calls++;
    if (!res.ok) return { ok: false, error: "http", status: res.status, headings: done, rows: saved, calls };
    const body = (await res.json()) as { data?: Row[] };
    const latest = new Map<string, Map<string, { year: number; usd: number }>>(); // heading → country → latest
    const labels = new Map<string, string>();
    for (const r of body.data ?? []) {
      if (r.flowCode && r.flowCode !== "X") continue;
      if (r.partnerCode != null && r.partnerCode !== 0) continue;
      const cc = ISO3[r.reporterISO ?? ""];
      const cmd = String(r.cmdCode ?? "");
      const y = Number(r.refYear ?? r.period);
      const v = Number(r.primaryValue);
      if (!cc || !chunk.includes(cmd) || !(v > 0) || !y) continue;
      if (r.cmdDesc) labels.set(cmd, r.cmdDesc);
      const m = latest.get(cmd) ?? new Map();
      const cur = m.get(cc);
      if (!cur || y > cur.year) m.set(cc, { year: y, usd: v });
      latest.set(cmd, m);
    }
    for (const [cmd, m] of latest) {
      const rows = [...m.entries()].sort((a, b) => b[1].usd - a[1].usd);
      const k = `HS:${cmd}`;
      const world = rows.reduce((s, [, x]) => s + x.usd, 0) / 1e6;
      await db.$transaction([
        db.tradeStat.deleteMany({ where: { key: k } }),
        db.tradeStatGroup.upsert({
          where: { key: k },
          create: { key: k, label: labels.get(cmd) ?? `HS ${cmd}`, source: "COMTRADE", worldUsdM: world, countries: rows.length, fetchedAt: new Date() },
          update: { label: labels.get(cmd) ?? `HS ${cmd}`, source: "COMTRADE", worldUsdM: world, countries: rows.length, fetchedAt: new Date() },
        }),
        db.tradeStat.createMany({ data: rows.map(([country, x], idx) => ({ key: k, country, year: x.year, usdM: Math.round(x.usd / 1e3) / 1e3, rank: idx + 1 })) }),
      ]);
      saved += rows.length;
      done++;
    }
  }
  return done ? { ok: true, headings: done, rows: saved, calls } : { ok: false, error: "empty", headings: 0, rows: 0, calls };
}
