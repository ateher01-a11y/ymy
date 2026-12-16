import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { convert, type Rates } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { CITIES, LAND_NETWORK, distanceKm, originCity, type City } from "@/lib/geo";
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

/** Reference tariffs, USD per chargeable tonne; density is tonnes charged per m³ (volume weight). */
const TARIFF: Record<FreightMode, { fixed: number; perKm: number; kmPerDay: number; extraDays: number; routeFactor: number; density: number; minT: number }> = {
  ROAD: { fixed: 15, perKm: 0.09, kmPerDay: 600, extraDays: 1, routeFactor: 1.25, density: 0.333, minT: 1 },
  RAIL: { fixed: 30, perKm: 0.045, kmPerDay: 450, extraDays: 4, routeFactor: 1.3, density: 0.5, minT: 10 },
  SEA: { fixed: 60, perKm: 0.012, kmPerDay: 550, extraDays: 4, routeFactor: 1.4, density: 1, minT: 1 },
  AIR: { fixed: 400, perKm: 0.55, kmPerDay: 6000, extraDays: 2, routeFactor: 1.1, density: 0.167, minT: 0.05 },
};

/** Demo carriers of each mode: price and speed factors, departures per week. */
const DEMO_CARRIERS: Record<FreightMode, { name: string; price: number; speed: number; perWeek: number }[]> = {
  SEA: [{ name: "Demo line Alpha", price: 1, speed: 1, perWeek: 2 }, { name: "Demo line Beta", price: 0.9, speed: 0.85, perWeek: 1 }, { name: "Demo line Gamma (express)", price: 1.25, speed: 1.2, perWeek: 3 }],
  RAIL: [{ name: "Demo rail Delta", price: 1, speed: 1, perWeek: 3 }, { name: "Demo rail Epsilon (block train)", price: 0.92, speed: 1.15, perWeek: 1 }],
  ROAD: [{ name: "Demo trucking Zeta", price: 1, speed: 1, perWeek: 7 }, { name: "Demo groupage Eta (LTL)", price: 0.85, speed: 0.8, perWeek: 2 }],
  AIR: [{ name: "Demo air Theta", price: 1, speed: 1, perWeek: 7 }, { name: "Demo air Iota (consolidated)", price: 0.8, speed: 0.7, perWeek: 2 }],
};

const landLinked = (a: City, b: City) => a.country === b.country || (LAND_NETWORK.has(a.country) && LAND_NETWORK.has(b.country));

export function chargeable(mode: FreightMode, c: Cargo) {
  const t = TARIFF[mode];
  return Math.max(c.tonnes, (c.m3 ?? 0) * t.density, t.minT);
}

function leg(mode: FreightMode, from: City, to: City, c: Cargo, carrier = DEMO_CARRIERS[mode][0]): Leg {
  const t = TARIFF[mode];
  const km = (mode === "SEA" ? seaKm(from, to) : null) ?? distanceKm(from, to) * t.routeFactor;
  const usd = (t.fixed + km * t.perKm) * chargeable(mode, c) * carrier.price * (c.kind === "liquid" && mode !== "SEA" ? 1.15 : 1);
  const days = Math.ceil(km / (t.kmPerDay * carrier.speed)) + t.extraDays;
  return { mode, from, to, km: Math.round(km), days, usd: Math.round(usd), carrier: carrier.name };
}

/** Ports to load or unload: the country's own ports nearest to the city, else the nearest reachable by land. */
export function portsNear(city: City, n = 2) {
  const own = CITIES.filter((p) => p.port && p.country === city.country);
  const pool = own.length ? own : CITIES.filter((p) => p.port && landLinked(p, city) && distanceKm(p, city) < 3500);
  return [...pool].sort((a, b) => distanceKm(a, city) - distanceKm(b, city)).slice(0, n);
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
function demoQuotes(c: Cargo): Itinerary[] {
  const out: Itinerary[] = [];
  const direct = distanceKm(c.from, c.to);
  if (c.from.id === c.to.id) return out;
  DEMO_CARRIERS.ROAD.forEach((k, i) => {
    if (landLinked(c.from, c.to) && direct < 7000) out.push(itinerary([leg("ROAD", c.from, c.to, c, k)], "demo", k.name, nextDeparture(k.perWeek, i)));
  });
  DEMO_CARRIERS.RAIL.forEach((k, i) => {
    if (landLinked(c.from, c.to) && direct > 300 && chargeable("RAIL", c) >= 10) out.push(itinerary([leg("RAIL", c.from, c.to, c, k)], "demo", k.name, nextDeparture(k.perWeek, i + 3)));
  });
  // Sea: road to the loading port, ocean leg along shipping lanes, road from the port of discharge.
  // Each line offers its best pair of ports.
  DEMO_CARRIERS.SEA.forEach((k, i) => {
    let best: Itinerary | null = null;
    for (const load of portsNear(c.from)) {
      for (const disch of portsNear(c.to)) {
        if (load.id === disch.id || seaKm(load, disch) == null || (seaKm(load, disch) ?? 0) < 300) continue;
        const legs: Leg[] = [];
        if (load.id !== c.from.id) legs.push(leg("ROAD", c.from, load, c));
        legs.push(leg("SEA", load, disch, c, k));
        if (disch.id !== c.to.id) legs.push(leg("ROAD", disch, c.to, c));
        const it = itinerary(legs, "demo", k.name, nextDeparture(k.perWeek, i + load.id.length));
        if (!best || it.usd + it.days * 50 < best.usd + best.days * 50) best = it;
      }
    }
    if (best) out.push(best);
  });
  if (direct > 800 && chargeable("AIR", c) <= 100) {
    DEMO_CARRIERS.AIR.forEach((k, i) => out.push(itinerary([leg("AIR", c.from, c.to, c, k)], "demo", k.name, nextDeparture(k.perWeek, i))));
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
async function platformQuotes(c: Cargo, rates: Rates): Promise<Itinerary[]> {
  const offers = await getActiveOffers();
  const out: Itinerary[] = [];
  for (const o of offers) {
    if (o.originCountry !== c.from.country || o.destCountry !== c.to.country) continue;
    const a = originCity(o.originCountry, o.origin);
    const b = originCity(o.destCountry, o.destination);
    if (!a || !b) continue;
    const mode: FreightMode = o.mode === "MULTIMODAL" ? "RAIL" : o.mode;
    const t = chargeable(mode, c);
    const unitT = o.capacityUnit === "TEU" ? 20 : o.capacityUnit === "kg" ? 0.001 : o.capacityUnit === "m3" ? 1 / TARIFF[mode].density : o.capacityUnit === "pallet" ? 1 : 1;
    const units = o.capacityUnit === "TEU" ? Math.ceil(t / 20) : t / unitT;
    if (Number(o.capacity) < units) continue;
    const main: Leg = { mode, from: a, to: b, km: Math.round(distanceKm(a, b) * TARIFF[mode].routeFactor), days: o.transitDays, usd: Math.round(convert(Number(o.price) * units, o.currency, "USD", rates)), carrier: o.carrier.name };
    const legs: Leg[] = [];
    if (a.id !== c.from.id) legs.push(leg("ROAD", c.from, a, c));
    legs.push(main);
    if (b.id !== c.to.id) legs.push(leg("ROAD", b, c.to, c));
    out.push(itinerary(legs, "platform", o.carrier.name, o.departsAt ?? nextDeparture(2, 0), { offerId: o.id }));
  }
  return out;
}

/** ATI.su: market road rate between the two cities (Russia and neighbours), with our transit time. */
async function atiQuotes(c: Cargo, rates: Rates): Promise<Itinerary[]> {
  if (c.from.id === c.to.id || !landLinked(c.from, c.to)) return [];
  const road = leg("ROAD", c.from, c.to, c);
  const q = await atiRoadQuote(c.from, c.to, { tonnes: c.tonnes, m3: c.m3, km: road.km });
  if (!q) return [];
  const usd = Math.round(convert(q.rub, "RUB", "USD", rates));
  const legs: Leg[] = [{ ...road, usd, carrier: "ATI.su" }];
  return [itinerary(legs, "ati", "ATI.su", nextDeparture(7, 0), { ati: { vat: q.vat, approximated: q.approximated, demo: q.demo, trucks: q.trucks } })];
}

/** All options for a cargo, best first by the chosen order, with cheapest / fastest / optimal marked. */
export async function searchFreight(c: Cargo, sort: "optimal" | "cheap" | "fast" = "optimal") {
  const rates = await getRates();
  const [platform, ati] = await Promise.all([platformQuotes(c, rates), atiQuotes(c, rates)]);
  const all = [...platform, ...ati, ...demoQuotes(c)];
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
