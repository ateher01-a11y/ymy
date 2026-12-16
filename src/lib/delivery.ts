import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { convert, type Rates } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { cityById, distanceKm, LAND_NETWORK, originCity, type City } from "@/lib/geo";

export const DEST_COOKIE = "ymy_dest";
export type Mode = "ROAD" | "RAIL" | "SEA";

/**
 * Reference tariffs for estimates, USD per tonne: a fixed part (loading, terminals) and a part per km,
 * with the speed used for transit time. Real carrier offers on the platform take priority over these.
 */
export const TARIFFS: Record<Mode, { fixed: number; perKm: number; kmPerDay: number; extraDays: number; routeFactor: number }> = {
  ROAD: { fixed: 15, perKm: 0.09, kmPerDay: 600, extraDays: 1, routeFactor: 1.25 },
  RAIL: { fixed: 30, perKm: 0.045, kmPerDay: 450, extraDays: 4, routeFactor: 1.3 },
  SEA: { fixed: 60, perKm: 0.012, kmPerDay: 550, extraDays: 10, routeFactor: 1.4 },
};
/** Payload of a 20-foot container, for carrier prices quoted per TEU. */
const TEU_TONNES = 20;

/** Kilograms in one unit of the product; null when the seller gave no weight for a piece-type unit. */
export function unitKg(unit: string, unitWeightKg: unknown): number | null {
  if (unitWeightKg != null && Number(unitWeightKg) > 0) return Number(unitWeightKg);
  if (unit === "t") return 1000;
  if (unit === "kg") return 1;
  return null;
}

export type Estimate = { perUnit: number; currency: string; days: number; mode: Mode; distance: number; source: "carrier" | "tariff"; carrier?: string; city: City };
type RouteOffer = Awaited<ReturnType<typeof getRouteOffers>>[number];

/** The buyer's delivery city: an explicit choice (filter) wins over the saved one. */
export async function getDestination(explicit?: string | null): Promise<City | null> {
  if (explicit !== undefined && explicit !== null) return cityById(explicit);
  return cityById((await cookies()).get(DEST_COOKIE)?.value);
}

/** Active carrier routes, cheapest first, used before the reference tariffs. */
export const getRouteOffers = cache(async () => {
  await connection();
  return db.logisticsOffer.findMany({
    where: { active: true, OR: [{ departsAt: null }, { departsAt: { gt: new Date() } }], carrier: { blocked: false } },
    include: { carrier: { select: { name: true } } },
    orderBy: { price: "asc" },
  });
});

function pickMode(from: City, to: City, km: number): Mode {
  if (from.country === to.country) return km < 2500 ? "ROAD" : "RAIL";
  if (LAND_NETWORK.has(from.country) && LAND_NETWORK.has(to.country)) return km < 1500 ? "ROAD" : "RAIL";
  return "SEA";
}

/**
 * Delivery cost per product unit to the buyer's city, in the product's currency, and transit days.
 * A matching carrier route on the platform (origin and destination country) is used first, with a road leg
 * to the city when the route ends elsewhere; otherwise the reference tariff by distance and mode.
 */
export function estimateDelivery(
  p: { originCountry: string; unit: string; unitWeightKg?: unknown; currency: string; company?: { city?: string | null; country?: string } | null },
  to: City, rates: Rates, offers: RouteOffer[] = [],
): Estimate | null {
  const kg = unitKg(p.unit, p.unitWeightKg);
  if (kg == null) return null;
  const tonnes = kg / 1000;
  const from = originCity(p.originCountry, p.company?.country === p.originCountry ? p.company?.city : null);
  if (!from) return null;
  const km = distanceKm(from, to);

  const offer = offers.find((o) => o.mode !== "AIR" && o.originCountry === p.originCountry && o.destCountry === to.country && ["t", "TEU", "kg"].includes(o.capacityUnit));
  if (offer && from.country !== to.country) {
    const perTonne = offer.capacityUnit === "t" ? Number(offer.price) : offer.capacityUnit === "kg" ? Number(offer.price) * 1000 : Number(offer.price) / TEU_TONNES;
    const end = to.country === offer.destCountry ? cityByName(offer.destination, to.country) : null;
    const lastKm = end && end.id !== to.id ? distanceKm(end, to) * TARIFFS.ROAD.routeFactor : 0;
    const lastUsd = lastKm ? TARIFFS.ROAD.fixed + lastKm * TARIFFS.ROAD.perKm : 0;
    const usd = (convert(perTonne, offer.currency, "USD", rates) + lastUsd) * tonnes;
    return {
      perUnit: round(convert(usd, "USD", p.currency, rates)), currency: p.currency,
      days: offer.transitDays + (lastKm ? Math.ceil(lastKm / TARIFFS.ROAD.kmPerDay) + 1 : 0),
      mode: offer.mode === "SEA" || offer.mode === "RAIL" || offer.mode === "ROAD" ? offer.mode : "SEA",
      distance: Math.round(km), source: "carrier", carrier: offer.carrier.name, city: to,
    };
  }
  const mode = pickMode(from, to, km);
  const t = TARIFFS[mode];
  const routeKm = km * t.routeFactor;
  const usd = from.id === to.id ? 0 : (t.fixed + routeKm * t.perKm) * tonnes;
  return {
    perUnit: round(convert(usd, "USD", p.currency, rates)), currency: p.currency,
    days: from.id === to.id ? 1 : Math.ceil(routeKm / t.kmPerDay) + t.extraDays,
    mode, distance: Math.round(km), source: "tariff", city: to,
  };
}

function cityByName(name: string, country: string) {
  return originCity(country, name);
}

function round(v: number) {
  return v >= 100 ? Math.round(v) : Math.round(v * 100) / 100;
}

const ratesOnce = cache(getRates);

/** Everything needed to estimate many products for one request: destination, rates, carrier routes (each loaded once). */
export const deliveryContext = cache(async (explicit?: string | null) => {
  const to = await getDestination(explicit);
  if (!to) return null;
  const [rates, offers] = await Promise.all([ratesOnce(), getRouteOffers()]);
  return { to, rates, offers };
});

/** Estimate for one product to the buyer's chosen city, or null (no city chosen, or no weight for the unit). */
export async function landedEstimate(p: Parameters<typeof estimateDelivery>[0], explicit?: string | null) {
  const ctx = await deliveryContext(explicit);
  return ctx ? estimateDelivery(p, ctx.to, ctx.rates, ctx.offers) : null;
}
