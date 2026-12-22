import type { Prisma } from "@prisma/client";

/**
 * A trip that can still be booked: active, not departed, its space auction (when it has one) not over.
 * Departure is a date without a clock time (stored as midnight UTC), so the trip stays open through that day.
 */
export function openTrips(now = new Date()): Prisma.LogisticsOfferWhereInput {
  return {
    active: true,
    AND: [
      { OR: [{ departsAt: null }, { departsAt: { gte: startOfDay(now) } }] },
      { OR: [{ auctionEndsAt: null }, { auctionEndsAt: { gt: now } }] },
    ],
  };
}
export const departed = (o: { departsAt: Date | null }, now = new Date()) => !!o.departsAt && o.departsAt < startOfDay(now);
export const isOpenTrip = (o: { active: boolean; departsAt: Date | null; auctionEndsAt: Date | null }, now = new Date()) =>
  o.active && !departed(o, now) && !(o.auctionEndsAt && o.auctionEndsAt <= now);

const startOfDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
