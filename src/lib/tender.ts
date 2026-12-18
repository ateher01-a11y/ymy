import type { Prisma } from "@prisma/client";
import { convert, type Rates } from "@/lib/money";

export type DeliveryOption = { mode: string; price: number; days?: number; via?: string; by?: string };

/** Terms where the seller already pays main carriage to the destination. */
const CARRIAGE_PAID = ["CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"];

export function deliveryOptions(json: Prisma.JsonValue | null): DeliveryOption[] {
  if (!Array.isArray(json)) return [];
  return (json as DeliveryOption[]).filter((o) => o && typeof o.price === "number");
}

export type BidLike = { unitPrice: Prisma.Decimal | number | string; currency: string; incoterm: string; deliveryOptions: Prisma.JsonValue | null };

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

export type BidItem = { itemId: string; price: number; quantity: number };
export function bidItems(json: Prisma.JsonValue | null | undefined): BidItem[] {
  if (!Array.isArray(json)) return [];
  return (json as BidItem[]).filter((i) => i && typeof i.itemId === "string" && Number(i.price) > 0 && Number(i.quantity) > 0);
}

type LotLike = { quantity: Prisma.Decimal | number | string; currency: string; items?: { id: string; quantity: Prisma.Decimal | number | string }[] };
type FullBid = BidLike & { quantity?: Prisma.Decimal | number | string | null; items?: Prisma.JsonValue | null };

/**
 * What a bid is worth for the whole lot: goods for the offered volume or positions, delivery
 * (per lot unit, from the cheapest option), coverage of the lot (1 = everything) and landed price
 * per unit of what is covered.
 */
export function bidValue(bid: FullBid, lot: LotLike, rates: Rates) {
  const Q = Number(lot.quantity);
  const c = landed(bid, lot.currency, rates);
  const its = bidItems(bid.items ?? null);
  const lotItems = lot.items ?? [];
  let goodsTotal: number;
  let coverage: number;
  if (lotItems.length && its.length) {
    goodsTotal = its.reduce((a, i) => a + convert(i.price, bid.currency, lot.currency, rates) * Number(i.quantity), 0);
    coverage = lotItems.reduce((a, it) => {
      const o = its.find((i) => i.itemId === it.id);
      return a + (o ? Math.min(1, Number(o.quantity) / Number(it.quantity)) : 0);
    }, 0) / lotItems.length;
  } else {
    const qty = bid.quantity != null ? Math.min(Number(bid.quantity), Q) : Q;
    coverage = Q > 0 ? qty / Q : 1;
    goodsTotal = c.goods * qty;
  }
  const covered = Math.max(Q * coverage, 1e-9);
  const freightTotal = c.freight * covered;
  const total = goodsTotal + freightTotal;
  return { goodsTotal, freightTotal, total, coverage, full: coverage >= 0.9999, perUnit: total / covered, goods: goodsTotal / covered, freight: c.freight, option: c.option, complete: c.complete };
}

/**
 * Order of offers. Buying: bids with a known delivery cost first (an offer without delivery is not
 * cheaper, only incomplete), then by landed price per unit. Selling: highest price first.
 */
export function rankBids<T extends { v: ReturnType<typeof bidValue> }>(list: T[], direction: string): T[] {
  if (direction === "SELL") return [...list].sort((a, b) => b.v.goods - a.v.goods);
  return [...list].sort((a, b) => Number(b.v.complete) - Number(a.v.complete) || a.v.perUnit - b.v.perUnit);
}
