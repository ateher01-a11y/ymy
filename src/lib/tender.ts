import type { Prisma } from "@prisma/client";
import { convert, type Rates } from "@/lib/money";

export type DeliveryOption = { mode: string; price: number; days?: number; via?: string; by?: string };

/** Terms where the seller already pays main carriage to the destination. */
const CARRIAGE_PAID = ["CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"];

export function deliveryOptions(json: Prisma.JsonValue | null): DeliveryOption[] {
  if (!Array.isArray(json)) return [];
  return (json as DeliveryOption[]).filter((o) => o && typeof o.price === "number");
}

type BidLike = { unitPrice: Prisma.Decimal | number | string; currency: string; incoterm: string; deliveryOptions: Prisma.JsonValue | null };

/**
 * Landed cost per unit in the buyer's currency: goods price plus the cheapest delivery option
 * offered with the bid. Without options, E/F-terms are marked as "carriage not included".
 */
export function landed(bid: BidLike, currency: string, rates: Rates) {
  const opts = deliveryOptions(bid.deliveryOptions);
  const cheapest = opts.reduce<DeliveryOption | null>((m, o) => (!m || o.price < m.price ? o : m), null);
  const goods = convert(bid.unitPrice, bid.currency, currency, rates);
  const freight = cheapest ? convert(cheapest.price, bid.currency, currency, rates) : 0;
  const carriageIncluded = CARRIAGE_PAID.includes(bid.incoterm);
  return { goods, freight, perUnit: goods + freight, option: cheapest, complete: !!cheapest || carriageIncluded };
}

export function isOpenForBids(r: { status: string; closesAt: Date }) {
  return r.status === "OPEN" && r.closesAt > new Date();
}
