import type { PrismaClient } from "@prisma/client";

const DAY = 86_400_000;
/** The smallest whole number of fortnights that moves `d` at least `ahead` days past `now`; the weekday stays. */
export function shiftDays(d: Date, now: Date, ahead: number): number {
  const lack = now.getTime() + ahead * DAY - d.getTime();
  return lack <= 0 ? 0 : Math.ceil(lack / (14 * DAY)) * 14;
}
const plus = (d: Date | null, days: number) => (d ? new Date(d.getTime() + days * DAY) : d);

/**
 * The example (demo) auctions, trips and promotions were given dates once, when they were created. Expired ones are
 * moved forward, so the sections keep showing how they work. Only rows of demo companies that no real company
 * touched: a lot with a deal, a bid of a real supplier, or a trip with a booking stays as it is.
 * Runs on deployment and in the daily job; needs the unfiltered client.
 */
export async function refreshDemoDates(db: PrismaClient, now = new Date()) {
  const [lots, trips, promos] = await Promise.all([
    db.rfq.findMany({
      where: { status: "OPEN", closesAt: { lt: new Date(now.getTime() + 2 * DAY) }, buyer: { demo: true }, deals: { none: {} }, bids: { none: { supplier: { demo: false } } } },
      select: { id: true, closesAt: true },
    }),
    db.logisticsOffer.findMany({
      where: { active: true, carrier: { demo: true }, bookings: { none: {} }, OR: [{ departsAt: { lt: new Date(now.getTime() + 2 * DAY) } }, { auctionEndsAt: { lt: new Date(now.getTime() + DAY) } }] },
      select: { id: true, departsAt: true, auctionEndsAt: true },
    }),
    db.product.findMany({ where: { company: { demo: true }, promoPercent: { gt: 0 }, promoUntil: { lt: new Date(now.getTime() + 2 * DAY) } }, select: { id: true, promoUntil: true } }),
  ]);
  await db.$transaction([
    ...lots.map((r) => db.rfq.update({ where: { id: r.id }, data: { closesAt: plus(r.closesAt, shiftDays(r.closesAt, now, 2))! } })),
    ...trips.map((o) => {
      const days = Math.max(o.departsAt ? shiftDays(o.departsAt, now, 2) : 0, o.auctionEndsAt ? shiftDays(o.auctionEndsAt, now, 1) : 0);
      return db.logisticsOffer.update({ where: { id: o.id }, data: { departsAt: plus(o.departsAt, days), auctionEndsAt: plus(o.auctionEndsAt, days) } });
    }),
    ...promos.map((p) => db.product.update({ where: { id: p.id }, data: { promoUntil: plus(p.promoUntil, shiftDays(p.promoUntil!, now, 2)) } })),
  ]);
  return { lots: lots.length, trips: trips.length, promos: promos.length };
}
