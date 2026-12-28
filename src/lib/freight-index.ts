import { connection } from "next/server";
import { db } from "@/lib/db";
import { searchFreight, type Itinerary } from "@/lib/freight";
import { cityById } from "@/lib/geo";
import { convert } from "@/lib/money";
import { getRates } from "@/lib/queries";

/** Reference lanes: a 20' container (20 t, 33 m³) door to door, cheapest option of the YMY freight search. */
export const REF_LANES: [string, string][] = [
  ["shanghai", "moscow"], ["shanghai", "spb"], ["ningbo", "novorossiysk"], ["qingdao", "vladivostok"], ["guangzhou", "almaty"],
  ["istanbul", "spb"], ["mumbai", "novorossiysk"], ["dubai", "moscow"], ["moscow", "tashkent"], ["shanghai", "rotterdam"],
  ["hamburg", "moscow"], ["spb", "istanbul"],
];

/** Monday 00:00 UTC of the week. */
export function weekOf(d = new Date()) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

const mainMode = (i: Itinerary) => i.legs.reduce((m, l) => (l.km > m.km ? l : m), i.legs[0]).mode;

/**
 * Weekly snapshot: reference lanes from the freight search (rate card, platform trips, partners) and market lanes
 * from carriers' trips and transport-competition offers placed on YMY this week (median, USD per unit).
 */
export async function snapshotFreightIndex(now = new Date()) {
  const week = weekOf(now);
  const rates = await getRates();
  const rows: { lane: string; usd: number; unit: string; sample: number }[] = [];
  for (const [a, b] of REF_LANES) {
    const from = cityById(a), to = cityById(b);
    if (!from || !to) continue;
    const list = await searchFreight({ from, to, tonnes: 20, m3: 33, kind: "container" }, "cheap").catch(() => []);
    if (!list.length) continue;
    rows.push({ lane: `REF:${a}-${b}:${mainMode(list[0])}`, usd: list[0].usd, unit: "20ft", sample: list.length });
  }
  const offers = await db.logisticsOffer.findMany({ where: { active: true, createdAt: { gte: new Date(week.getTime() - 28 * 86400_000) } }, select: { originCountry: true, destCountry: true, mode: true, capacityUnit: true, price: true, currency: true } });
  const bids = await db.freightBid.findMany({ where: { createdAt: { gte: week }, status: { not: "WITHDRAWN" }, tender: { containers: { gt: 0 } } }, select: { price: true, currency: true, mode: true, tender: { select: { originCountry: true, destCountry: true, containers: true, mode: true } } } });
  const groups = new Map<string, number[]>();
  const add = (k: string, v: number) => groups.set(k, [...(groups.get(k) ?? []), v]);
  for (const o of offers) add(`MKT:${o.originCountry}-${o.destCountry}:${o.mode}|${o.capacityUnit}`, convert(o.price, o.currency, "USD", rates));
  for (const b of bids) add(`MKT:${b.tender.originCountry}-${b.tender.destCountry}:${b.mode}|TEU`, convert(b.price, b.currency, "USD", rates) / (b.tender.containers ?? 1));
  for (const [k, v] of groups) {
    const [lane, unit] = k.split("|");
    rows.push({ lane, usd: median(v), unit, sample: v.length });
  }
  for (const r of rows) {
    const usd = Math.round(r.usd * 100) / 100;
    await db.freightIndexPoint.upsert({ where: { lane_week: { lane: r.lane, week } }, create: { lane: r.lane, week, usd, unit: r.unit, sample: r.sample }, update: { usd, unit: r.unit, sample: r.sample } });
  }
  return { week: week.toISOString().slice(0, 10), lanes: rows.length };
}

export type IndexLane = { lane: string; kind: "REF" | "MKT"; from: string; to: string; mode: string; unit: string; points: { week: Date; usd: number; sample: number }[] };

/** The last 26 weeks by lane; takes this week's snapshot first when it is missing. */
export async function getFreightIndex(): Promise<IndexLane[]> {
  await connection();
  const week = weekOf();
  if (!(await db.freightIndexPoint.findFirst({ where: { week, lane: { startsWith: "REF:" } }, select: { id: true } }))) await snapshotFreightIndex();
  const pts = await db.freightIndexPoint.findMany({ where: { week: { gte: new Date(week.getTime() - 25 * 7 * 86400_000) } }, orderBy: { week: "asc" } });
  const by = new Map<string, IndexLane>();
  for (const p of pts) {
    const [kind, route, mode] = p.lane.split(":");
    const [from, to] = route.split("-");
    const l = by.get(`${p.lane}|${p.unit}`) ?? { lane: p.lane, kind: kind as "REF" | "MKT", from, to, mode, unit: p.unit, points: [] };
    l.points.push({ week: p.week, usd: Number(p.usd), sample: p.sample });
    by.set(`${p.lane}|${p.unit}`, l);
  }
  return [...by.values()];
}

/** Published market indices to compare with (links only: their data is licensed). */
export const PUBLIC_INDICES = [
  { name: "Drewry World Container Index", url: "https://www.drewry.co.uk/supply-chain-advisors/supply-chain-expertise/world-container-index-assessed-by-drewry" },
  { name: "Freightos Baltic Index (FBX)", url: "https://terminal.freightos.com/freightos-baltic-index-global-container-pricing-index/" },
  { name: "SCFI (Shanghai Shipping Exchange)", url: "https://en.sse.net.cn/indices/scfinew.jsp" },
  { name: "Xeneta XSI", url: "https://www.xeneta.com/" },
  { name: "Baltic Dry Index", url: "https://www.balticexchange.com/en/data-services/market-information0/dry-services.html" },
  { name: "ATI.su road freight index", url: "https://ati.su/" },
];
