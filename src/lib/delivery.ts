import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { convert, type Rates } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { cityById, distanceKm, landLinked, originCity, portsNear, type City } from "@/lib/geo";
import { seaKm } from "@/lib/sea";
import { ROUTE_FACTOR, handlingCost, legCost, modeFits, teusFor, type RateCard, type RateMode } from "@/lib/rates";
import { getRateCard } from "@/lib/rate-card";
import { unitKg } from "@/lib/lot";

export const DEST_COOKIE = "ymy_dest";
export type Mode = RateMode;

export { unitKg } from "@/lib/lot";

/** One leg of the calculation, in roubles, with the rate that was applied. */
export type CalcLeg = { mode: Mode; from: City; to: City; km: number; rub: number; basis: "weight" | "volume" | "container" | "offer"; rate: number; chargeable: number; fixedRub: number; handlingRub: number; teus?: number; days: number; carrier?: string; bulk?: boolean };
export type Estimate = {
  perUnit: number; // delivery per product unit, product currency
  currency: string;
  days: number;
  mode: Mode; // mode of the longest leg
  distance: number; // route km, all legs
  source: "carrier" | "tariff";
  carrier?: string;
  city: City;
  from: City;
  legs: CalcLeg[];
  lot: { qty: number; tons: number; m3?: number; rub: number; asked: boolean }; // the shipment: the buyer's quantity (asked) or the minimum order
};
type RouteOffer = Awaited<ReturnType<typeof getRouteOffers>>[number];
type Product = {
  originCountry: string; hsCode?: string | null; unit: string; unitWeightKg?: unknown; unitVolumeM3?: unknown; moq?: unknown; currency: string;
  company?: { city?: string | null; country?: string } | null;
};

/** The buyer's delivery city: an explicit choice (filter) wins over the saved one. */
export async function getDestination(explicit?: string | null): Promise<City | null> {
  if (explicit !== undefined && explicit !== null) return cityById(explicit);
  return cityById((await cookies()).get(DEST_COOKIE)?.value);
}

/** Active carrier routes, cheapest first, used alongside the rate card. */
export const getRouteOffers = cache(async () => {
  await connection();
  return db.logisticsOffer.findMany({
    where: { active: true, OR: [{ departsAt: null }, { departsAt: { gt: new Date() } }], carrier: { blocked: false } },
    include: { carrier: { select: { name: true } } },
    orderBy: { price: "asc" },
  });
});

function tariffLeg(mode: Mode, from: City, to: City, tons: number, m3: number | undefined, card: RateCard, km?: number): CalcLeg {
  const dist = Math.round(km ?? distanceKm(from, to) * ROUTE_FACTOR[mode]);
  const c = legCost(mode, tons, m3, dist, card);
  return { mode, from, to, km: dist, rub: c.rub, basis: c.basis, rate: c.rate, chargeable: c.chargeable, fixedRub: c.fixedRub, handlingRub: c.handlingRub, teus: c.teus, days: c.days, bulk: c.bulk };
}

/** Land leg to or from a port or terminal: by truck while the lot fits trucks, by rail when that is cheaper or the only way. */
function landLeg(from: City, to: City, tons: number, m3: number | undefined, card: RateCard): CalcLeg | null {
  const opts: CalcLeg[] = [];
  if (modeFits("ROAD", tons, card)) opts.push(tariffLeg("ROAD", from, to, tons, m3, card));
  if (landLinked(from, to) && (distanceKm(from, to) > 150 || !opts.length)) opts.push(tariffLeg("RAIL", from, to, tons, m3, card));
  return opts.length ? opts.reduce((m, l) => (l.rub < m.rub ? l : m)) : null;
}

/**
 * Delivery of the product to the buyer's city. The shipment is the minimum order (a realistic lot, so minimum
 * charges and volume weight count); every route that can carry it is priced and the cheapest wins:
 * road, rail, sea through the nearest ports (with road legs to and from them) and carriers' routes on the
 * platform (with road legs). Costs come from the rate card, in roubles, then per unit in the product's currency.
 */
export function estimateDelivery(p: Product, to: City, rates: Rates, offers: RouteOffer[], card: RateCard, wantQty?: number | null): Estimate | null {
  const kg = unitKg(p.unit, p.unitWeightKg);
  if (kg == null) return null;
  const from = originCity(p.originCountry, p.company?.country === p.originCountry ? p.company?.city : null);
  if (!from) return null;
  const asked = wantQty != null && wantQty > 0;
  const qty = asked ? wantQty : Math.max(Number(p.moq ?? 1) || 1, kg >= 1000 ? 1 : 0.001);
  const tons = (kg * qty) / 1000;
  const m3 = p.unitVolumeM3 != null && Number(p.unitVolumeM3) > 0 ? Number(p.unitVolumeM3) * qty : undefined;
  const direct = distanceKm(from, to);
  const routes: { legs: CalcLeg[]; source: Estimate["source"]; carrier?: string }[] = [];

  const road = modeFits("ROAD", tons, card);
  const land = (a: City, b: City) => (a.id === b.id ? [] : landLeg(a, b, tons, m3, card));
  if (from.id === to.id) routes.push({ legs: [tariffLeg("ROAD", from, to, tons, m3, card, 30)], source: "tariff" });
  else {
    if (road && landLinked(from, to) && direct < 7000) routes.push({ legs: [tariffLeg("ROAD", from, to, tons, m3, card)], source: "tariff" });
    if (landLinked(from, to) && (direct > 400 || !road)) routes.push({ legs: [tariffLeg("RAIL", from, to, tons, m3, card)], source: "tariff" });
    for (const load of portsNear(from)) for (const disch of portsNear(to)) {
      const sea = load.id === disch.id ? null : seaKm(load, disch);
      if (sea == null || sea < 300) continue;
      const pre = land(from, load), post = land(disch, to);
      if (pre === null || post === null) continue;
      routes.push({ legs: [...[pre].flat(), tariffLeg("SEA", load, disch, tons, m3, card, sea), ...[post].flat()], source: "tariff" });
    }
    for (const o of offers) {
      if (o.mode === "AIR" || o.originCountry !== from.country || o.destCountry !== to.country || !["t", "TEU", "kg"].includes(o.capacityUnit)) continue;
      const a = originCity(o.originCountry, o.origin);
      const b = originCity(o.destCountry, o.destination);
      if (!a || !b) continue;
      const units = o.capacityUnit === "t" ? Math.max(tons, 1) : o.capacityUnit === "kg" ? tons * 1000 : teusFor(tons, m3, card);
      if (units > Number(o.capacity)) continue; // the trip has no room for the whole lot
      const mode: Mode = o.mode === "SEA" || o.mode === "RAIL" || o.mode === "ROAD" ? o.mode : "RAIL";
      const km = Math.round(mode === "SEA" ? seaKm(a, b) ?? distanceKm(a, b) : distanceKm(a, b) * ROUTE_FACTOR[mode]);
      const handlingRub = Math.round(handlingCost(mode, tons, o.capacityUnit === "TEU" ? units : undefined, card));
      const rub = Math.round(convert(Number(o.price) * units, o.currency, "RUB", rates)) + handlingRub;
      const pre = land(from, a), post = land(b, to);
      if (pre === null || post === null) continue;
      const legs: CalcLeg[] = [...[pre].flat()];
      legs.push({ mode, from: a, to: b, km, rub, basis: "offer", rate: tons > 0 && km > 0 ? (rub - handlingRub) / tons / km : 0, chargeable: units, fixedRub: 0, handlingRub, teus: o.capacityUnit === "TEU" ? units : undefined, days: o.transitDays, carrier: o.carrier.name });
      legs.push(...[post].flat());
      routes.push({ legs, source: "carrier", carrier: o.carrier.name });
    }
  }
  if (!routes.length) return null;
  const total = (r: (typeof routes)[number]) => r.legs.reduce((s, l) => s + l.rub, 0);
  const best = routes.reduce((m, r) => (total(r) < total(m) ? r : m));
  const rub = total(best);
  const main = best.legs.reduce((m, l) => (l.km > m.km ? l : m));
  return {
    perUnit: round(convert(rub / qty, "RUB", p.currency, rates)),
    currency: p.currency,
    days: best.legs.reduce((s, l) => s + l.days, 0),
    mode: main.mode,
    distance: best.legs.reduce((s, l) => s + l.km, 0),
    source: best.source,
    carrier: best.carrier,
    city: to,
    from,
    legs: best.legs,
    lot: { qty, tons, m3, rub, asked },
  };
}

function round(v: number) {
  return v >= 100 ? Math.round(v) : Math.round(v * 100) / 100;
}

const ratesOnce = cache(getRates);

/** Everything needed to estimate many products for one request: destination, rates, carrier routes, rate card. */
export const deliveryContext = cache(async (explicit?: string | null) => {
  const to = await getDestination(explicit);
  if (!to) return null;
  const [rates, offers, rc] = await Promise.all([ratesOnce(), getRouteOffers(), getRateCard()]);
  return { to, rates, offers, card: rc.card, scenario: rc.scenario };
});

/** Estimate for one product to the buyer's chosen city, or null (no city chosen, or no weight for the unit). */
export async function landedEstimate(p: Product, explicit?: string | null, qty?: number | null) {
  const ctx = await deliveryContext(explicit);
  return ctx ? estimateDelivery(p, ctx.to, ctx.rates, ctx.offers, ctx.card, qty) : null;
}
