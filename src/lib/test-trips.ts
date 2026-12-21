import "server-only";
import { Prisma, type TransportMode } from "@prisma/client";
import { dbAll as db } from "@/lib/db";
import { CITIES, distanceKm, landLinked, originCity, type City } from "@/lib/geo";
import { seaKm } from "@/lib/sea";
import { ROUTE_FACTOR, type RateCard, type RateMode } from "@/lib/rates";

/**
 * Test trips: invented carriers' routes with free space, priced from the rate card ±15–20%, so the catalog's
 * delivery estimates and the freight search can be tried with "real-looking" carrier offers before carrier
 * APIs are connected. Test carriers carry regScheme TEST_SCHEME; everything is removed in one action.
 */
export const TEST_SCHEME = "DEMO-FREIGHT";

const CARRIERS: { key: string; name: string; country: string; city: string; mode: TransportMode }[] = [
  { key: "road", name: "Test Trucking (test data)", country: "RU", city: "Moscow", mode: "ROAD" },
  { key: "road2", name: "Test Eurasia Road (test data)", country: "KZ", city: "Almaty", mode: "ROAD" },
  { key: "rail", name: "Test Rail Cargo (test data)", country: "RU", city: "Yekaterinburg", mode: "RAIL" },
  { key: "sea", name: "Test Ocean Line (test data)", country: "TR", city: "Istanbul", mode: "SEA" },
  { key: "sea2", name: "Test Asia Feeder (test data)", country: "CN", city: "Shanghai", mode: "SEA" },
  { key: "air", name: "Test Air Cargo (test data)", country: "AE", city: "Dubai", mode: "AIR" },
];

/** Destinations buyers pick most: Russian cities first, then large hubs abroad. */
const DEST_IDS = ["moscow", "spb", "kazan", "yekaterinburg", "novosibirsk", "rostov", "krasnodar", "samara", "nizhny", "vladivostok", "novorossiysk", "minsk", "almaty", "tashkent", "istanbul", "dubai", "hamburg", "rotterdam", "shanghai", "mumbai"];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

async function ensureCarriers() {
  const out = new Map<string, string>();
  for (const [i, c] of CARRIERS.entries()) {
    const regNumber = `TEST-FR-${String(i + 1).padStart(2, "0")}`;
    const found = await db.company.findFirst({ where: { regScheme: TEST_SCHEME, regNumber }, select: { id: true } });
    const id = found?.id ?? (await db.company.create({
      data: {
        type: "CARRIER", name: c.name, country: c.country, city: c.city, regScheme: TEST_SCHEME, regNumber, demo: true,
        description: { en: "Test carrier: invented routes and prices for trying delivery calculations.", ru: "Тестовый перевозчик: придуманные маршруты и цены для проверки расчёта доставки." },
      },
      select: { id: true },
    })).id;
    out.set(c.key, id);
  }
  return out;
}

/** Price per capacity unit (roubles, without loading/unloading, which the calculation adds), from the card. */
function unitPrice(mode: RateMode, km: number, card: RateCard): { unit: string; price: number; capacity: [number, number] } {
  const c = card.CONTAINER;
  if (mode === "ROAD") return { unit: "t", price: card.ROAD.fixedPerTon + km * card.ROAD.perTonKm, capacity: [5, 20] };
  if (mode === "RAIL") return { unit: "TEU", price: c.railFixedPerTeu + km * c.railPerTeuKm, capacity: [20, 120] };
  if (mode === "SEA") return { unit: "TEU", price: c.seaFixedPerTeu + km * c.seaPerTeuKm, capacity: [50, 1500] };
  return { unit: "kg", price: (card.AIR.fixedPerTon + km * card.AIR.perTonKm) / 1000, capacity: [500, 20000] };
}

/** Creates `count` test trips from producers' cities to buyers' cities; returns how many were created. */
export async function generateTestTrips(count: number, card: RateCard, seed = Date.now()) {
  const rand = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const carriers = await ensureCarriers();
  // Origins: where the catalog's producers are.
  const companies = await db.company.findMany({ where: { products: { some: {} } }, select: { country: true, city: true }, distinct: ["country", "city"], take: 400 });
  const origins = [...new Map(companies.map((c) => originCity(c.country, c.city)).filter((c): c is City => !!c).map((c) => [c.id, c])).values()];
  const dests = DEST_IDS.map((id) => CITIES.find((c) => c.id === id)).filter((c): c is City => !!c);
  if (!origins.length || !dests.length) return 0;
  const data: Prisma.LogisticsOfferCreateManyInput[] = [];
  for (let k = 0; k < count * 6 && data.length < count; k++) {
    const from = pick(origins);
    const to = rand() < 0.6 ? pick(dests.slice(0, 11)) : pick(dests);
    if (from.id === to.id) continue;
    const direct = distanceKm(from, to);
    const options: RateMode[] = [];
    if (landLinked(from, to) && direct < 4500) options.push("ROAD");
    if (landLinked(from, to) && direct > 800) options.push("RAIL");
    if (from.port && to.port && (seaKm(from, to) ?? 0) > 300) options.push("SEA");
    if (direct > 1500 && rand() < 0.2) options.push("AIR");
    if (!options.length) continue;
    const mode = pick(options);
    const km = Math.round(mode === "SEA" ? seaKm(from, to)! : direct * ROUTE_FACTOR[mode]);
    const u = unitPrice(mode, km, card);
    const factor = 0.8 + rand() * 0.35; // carriers differ: −20% … +15% to the reference rate
    const hot = rand() < 0.1;
    const carrierKey = mode === "ROAD" ? (["RU", "BY"].includes(from.country) ? "road" : pick(["road", "road2"])) : mode === "SEA" ? pick(["sea", "sea2"]) : mode === "RAIL" ? "rail" : "air";
    const r = card[mode];
    data.push({
      carrierId: carriers.get(carrierKey)!,
      mode,
      origin: from.en,
      originCountry: from.country,
      destination: to.en,
      destCountry: to.country,
      via: [],
      departsAt: new Date(Date.now() + (1 + Math.floor(rand() * 30)) * 86_400_000),
      transitDays: Math.ceil(km / r.kmPerDay) + r.extraDays,
      capacity: new Prisma.Decimal(Math.round(u.capacity[0] + rand() * (u.capacity[1] - u.capacity[0]))),
      capacityUnit: u.unit,
      price: new Prisma.Decimal(Math.round(u.price * factor * (hot ? 0.85 : 1) * 100) / 100),
      currency: "RUB",
      hot,
    });
  }
  await db.logisticsOffer.createMany({ data });
  return data.length;
}

/** Removes test trips (ones with bookings are switched off instead). */
export async function deleteTestTrips() {
  const where = { carrier: { regScheme: TEST_SCHEME } };
  const off = await db.logisticsOffer.updateMany({ where: { ...where, bookings: { some: {} } }, data: { active: false } });
  const del = await db.logisticsOffer.deleteMany({ where: { ...where, bookings: { none: {} } } });
  return del.count + off.count;
}

export async function countTestTrips() {
  return db.logisticsOffer.count({ where: { active: true, carrier: { regScheme: TEST_SCHEME } } });
}
