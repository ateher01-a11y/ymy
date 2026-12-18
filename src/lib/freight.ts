import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { convert, type Rates } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { distanceKm, landLinked, originCity, portsNear, type City } from "@/lib/geo";
import { ROUTE_FACTOR, legCost, type RateCard } from "@/lib/rates";
import { getRateCard } from "@/lib/rate-card";
import { seaKm } from "@/lib/sea";
import { atiMode, atiRoadQuote, type AtiQuote } from "@/lib/ati";

/**
 * Freight aggregator: "Aviasales for cargo". Every rate source is an adapter that quotes legs for a cargo;
 * the aggregator joins legs into door-to-door itineraries (road / rail / sea / air, with pre- and on-carriage
 * to ports) and ranks them by price and time. Sources today: carriers on the platform (bookable) and demo
 * sources for each mode. External rate APIs plug in as further adapters (see SOURCES, status "planned").
 */

export type FreightMode = "ROAD" | "RAIL" | "SEA" | "AIR";
export type CargoKind = "general" | "bulk" | "liquid" | "container";
export type Cargo = { from: City; to: City; tonnes: number; m3?: number; kind: CargoKind };

export type Leg = { mode: FreightMode; from: City; to: City; km: number; days: number; usd: number; carrier: string };
export type Itinerary = {
  id: string;
  legs: Leg[];
  usd: number;
  days: number; // waiting for departure + transit
  departs: Date;
  source: "platform" | "demo" | "ati";
  ati?: Pick<AtiQuote, "vat" | "approximated" | "demo" | "trucks">;
  offerId?: string; // platform offer to book
  carrier: string;
  badges: ("cheapest" | "fastest" | "optimal")[];
};

/** Rate sources: connected, demo, and planned integrations (no keys yet). */
export type SourceStatus = "connected" | "demo" | "test" | "planned";
const BASE_SOURCES: { id: string; name: string; modes: FreightMode[]; status: SourceStatus }[] = [
  { id: "platform", name: "YMY carriers", modes: ["SEA", "RAIL", "ROAD", "AIR"], status: "connected" },
  { id: "demo-sea", name: "Demo ocean lines", modes: ["SEA"], status: "demo" },
  { id: "demo-rail", name: "Demo rail operators", modes: ["RAIL"], status: "demo" },
  { id: "demo-road", name: "Demo road freight exchange", modes: ["ROAD"], status: "demo" },
  { id: "demo-air", name: "Demo air cargo", modes: ["AIR"], status: "demo" },
  { id: "test-rates", name: "YMY test rate API", modes: ["ROAD", "RAIL", "SEA", "AIR"], status: "test" },
  { id: "freightos", name: "Freightos / WebCargo", modes: ["SEA", "AIR"], status: "planned" },
  { id: "searates", name: "SeaRates", modes: ["SEA", "RAIL", "ROAD"], status: "planned" },
  { id: "cargoone", name: "cargo.one", modes: ["AIR"], status: "planned" },
  { id: "lines", name: "Ocean carrier APIs (spot rates)", modes: ["SEA"], status: "planned" },
  { id: "ati", name: "ATI.su", modes: ["ROAD"], status: "planned" },
  { id: "rzd", name: "RZD cargo services", modes: ["RAIL"], status: "planned" },
  { id: "port-spb", name: "Partner port, St Petersburg", modes: ["SEA"], status: "planned" },
];

/** Rate sources with their current state: ATI.su is live with a token, a test answer in its demo mode. */
export function getSources() {
  const ati = atiMode();
  return BASE_SOURCES.map((x) => (x.id === "ati" && ati !== "off" ? { ...x, status: (ati === "live" ? "connected" : "test") as SourceStatus } : x));
}

/** Demo carriers of each mode: price and speed factors, departures per week. */
const DEMO_CARRIERS: Record<FreightMode, { name: string; price: number; speed: number; perWeek: number }[]> = {
  SEA: [{ name: "Demo line Alpha", price: 1, speed: 1, perWeek: 2 }, { name: "Demo line Beta", price: 0.9, speed: 0.85, perWeek: 1 }, { name: "Demo line Gamma (express)", price: 1.25, speed: 1.2, perWeek: 3 }],
  RAIL: [{ name: "Demo rail Delta", price: 1, speed: 1, perWeek: 3 }, { name: "Demo rail Epsilon (block train)", price: 0.92, speed: 1.15, perWeek: 1 }],
  ROAD: [{ name: "Demo trucking Zeta", price: 1, speed: 1, perWeek: 7 }, { name: "Demo groupage Eta (LTL)", price: 0.85, speed: 0.8, perWeek: 2 }],
  AIR: [{ name: "Demo air Theta", price: 1, speed: 1, perWeek: 7 }, { name: "Demo air Iota (consolidated)", price: 0.8, speed: 0.7, perWeek: 2 }],
};

/** What a search needs besides the cargo: the test rate card (roubles) and exchange rates. */
type Ctx = { card: RateCard; rates: Rates };

/** Chargeable tonnes of a mode: the cargo weight, at least the mode's minimum. */
export function chargeable(mode: FreightMode, c: Cargo, card: RateCard) {
  return Math.max(c.tonnes, card[mode].minTons);
}

function leg(mode: FreightMode, from: City, to: City, c: Cargo, x: Ctx, carrier = DEMO_CARRIERS[mode][0]): Leg {
  const km = Math.round((mode === "SEA" ? seaKm(from, to) : null) ?? distanceKm(from, to) * ROUTE_FACTOR[mode]);
  const cost = legCost(mode, c.tonnes, c.m3, km, x.card);
  const rub = cost.rub * carrier.price * (c.kind === "liquid" && mode !== "SEA" ? 1.15 : 1);
  const days = Math.ceil(km / (x.card[mode].kmPerDay * carrier.speed)) + x.card[mode].extraDays;
  return { mode, from, to, km, days, usd: Math.round(convert(rub, "RUB", "USD", x.rates)), carrier: carrier.name };
}

function nextDeparture(perWeek: number, seed: number, today = new Date()) {
  const gap = Math.max(1, Math.round(7 / perWeek));
  const d = new Date(today);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 1 + (seed % gap));
  return d;
}

function itinerary(legs: Leg[], source: Itinerary["source"], carrier: string, departs: Date, extra: Partial<Itinerary> = {}): Itinerary {
  const now = Date.now();
  const wait = Math.max(0, Math.ceil((departs.getTime() - now) / 86400_000));
  const id = `${source}:${carrier}:${legs.map((l) => `${l.mode}-${l.from.id}-${l.to.id}`).join("/")}`;
  return { id, legs, usd: legs.reduce((s, l) => s + l.usd, 0), days: wait + legs.reduce((s, l) => s + l.days, 0), departs, source, carrier, badges: [], ...extra };
}

/** Demo sources: every mode and carrier that can serve the route, with ports and road legs added. */
function demoQuotes(c: Cargo, x: Ctx): Itinerary[] {
  const out: Itinerary[] = [];
  const direct = distanceKm(c.from, c.to);
  if (c.from.id === c.to.id) return out;
  DEMO_CARRIERS.ROAD.forEach((k, i) => {
    if (landLinked(c.from, c.to) && direct < 7000) out.push(itinerary([leg("ROAD", c.from, c.to, c, x, k)], "demo", k.name, nextDeparture(k.perWeek, i)));
  });
  DEMO_CARRIERS.RAIL.forEach((k, i) => {
    if (landLinked(c.from, c.to) && direct > 300 && chargeable("RAIL", c, x.card) >= 10) out.push(itinerary([leg("RAIL", c.from, c.to, c, x, k)], "demo", k.name, nextDeparture(k.perWeek, i + 3)));
  });
  // Sea: road to the loading port, ocean leg along shipping lanes, road from the port of discharge.
  // Each line offers its best pair of ports.
  DEMO_CARRIERS.SEA.forEach((k, i) => {
    let best: Itinerary | null = null;
    for (const load of portsNear(c.from)) {
      for (const disch of portsNear(c.to)) {
        if (load.id === disch.id || seaKm(load, disch) == null || (seaKm(load, disch) ?? 0) < 300) continue;
        const legs: Leg[] = [];
        if (load.id !== c.from.id) legs.push(leg("ROAD", c.from, load, c, x));
        legs.push(leg("SEA", load, disch, c, x, k));
        if (disch.id !== c.to.id) legs.push(leg("ROAD", disch, c.to, c, x));
        const it = itinerary(legs, "demo", k.name, nextDeparture(k.perWeek, i + load.id.length));
        if (!best || it.usd + it.days * 50 < best.usd + best.days * 50) best = it;
      }
    }
    if (best) out.push(best);
  });
  if (direct > 800 && chargeable("AIR", c, x.card) <= 100) {
    DEMO_CARRIERS.AIR.forEach((k, i) => out.push(itinerary([leg("AIR", c.from, c.to, c, x, k)], "demo", k.name, nextDeparture(k.perWeek, i))));
  }
  return out;
}

const getActiveOffers = cache(async () => {
  await connection();
  return db.logisticsOffer.findMany({
    where: { active: true, OR: [{ departsAt: null }, { departsAt: { gt: new Date() } }], carrier: { blocked: false } },
    include: { carrier: { select: { name: true } } },
  });
});

/** Platform source: carriers' published routes, with road legs to and from their terminals. Bookable. */
async function platformQuotes(c: Cargo, x: Ctx): Promise<Itinerary[]> {
  const offers = await getActiveOffers();
  const out: Itinerary[] = [];
  for (const o of offers) {
    if (o.originCountry !== c.from.country || o.destCountry !== c.to.country) continue;
    const a = originCity(o.originCountry, o.origin);
    const b = originCity(o.destCountry, o.destination);
    if (!a || !b) continue;
    const mode: FreightMode = o.mode === "MULTIMODAL" ? "RAIL" : o.mode;
    const t = chargeable(mode, c, x.card);
    const units = o.capacityUnit === "TEU" ? Math.ceil(t / 20) : o.capacityUnit === "kg" ? t * 1000 : o.capacityUnit === "m3" ? c.m3 ?? t * 3 : t;
    if (Number(o.capacity) < units) continue;
    const main: Leg = { mode, from: a, to: b, km: Math.round((mode === "SEA" ? seaKm(a, b) : null) ?? distanceKm(a, b) * ROUTE_FACTOR[mode]), days: o.transitDays, usd: Math.round(convert(Number(o.price) * units, o.currency, "USD", x.rates)), carrier: o.carrier.name };
    const legs: Leg[] = [];
    if (a.id !== c.from.id) legs.push(leg("ROAD", c.from, a, c, x));
    legs.push(main);
    if (b.id !== c.to.id) legs.push(leg("ROAD", b, c.to, c, x));
    out.push(itinerary(legs, "platform", o.carrier.name, o.departsAt ?? nextDeparture(2, 0), { offerId: o.id }));
  }
  return out;
}

/** ATI.su: market road rate between the two cities (Russia and neighbours), with our transit time. */
async function atiQuotes(c: Cargo, x: Ctx): Promise<Itinerary[]> {
  if (c.from.id === c.to.id || !landLinked(c.from, c.to)) return [];
  const road = leg("ROAD", c.from, c.to, c, x);
  const q = await atiRoadQuote(c.from, c.to, { tonnes: c.tonnes, m3: c.m3, km: road.km });
  if (!q) return [];
  const usd = Math.round(convert(q.rub, "RUB", "USD", x.rates));
  const legs: Leg[] = [{ ...road, usd, carrier: "ATI.su" }];
  return [itinerary(legs, "ati", "ATI.su", nextDeparture(7, 0), { ati: { vat: q.vat, approximated: q.approximated, demo: q.demo, trucks: q.trucks } })];
}

/** All options for a cargo, best first by the chosen order, with cheapest / fastest / optimal marked. */
export async function searchFreight(c: Cargo, sort: "optimal" | "cheap" | "fast" = "optimal") {
  const [rates, rc] = await Promise.all([getRates(), getRateCard()]);
  const x: Ctx = { card: rc.card, rates };
  const [platform, ati] = await Promise.all([platformQuotes(c, x), atiQuotes(c, x)]);
  const all = [...platform, ...ati, ...demoQuotes(c, x)];
  // One option per route and carrier.
  const seen = new Set<string>();
  const list = all.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
  if (!list.length) return [];
  const minUsd = Math.min(...list.map((x) => x.usd));
  const minDays = Math.min(...list.map((x) => x.days));
  const score = (x: Itinerary) => x.usd / minUsd + x.days / minDays;
  const cheapest = list.reduce((m, x) => (x.usd < m.usd ? x : m));
  const fastest = list.reduce((m, x) => (x.days < m.days || (x.days === m.days && x.usd < m.usd) ? x : m));
  const optimal = list.reduce((m, x) => (score(x) < score(m) ? x : m));
  cheapest.badges.push("cheapest");
  fastest.badges.push("fastest");
  optimal.badges.push("optimal");
  const order = { optimal: (a: Itinerary, b: Itinerary) => score(a) - score(b), cheap: (a: Itinerary, b: Itinerary) => a.usd - b.usd, fast: (a: Itinerary, b: Itinerary) => a.days - b.days || a.usd - b.usd }[sort];
  return list.sort(order);
}
