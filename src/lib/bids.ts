import "server-only";
import { z } from "zod";
import { Incoterm, Prisma, RfqDirection, RfqFormat, type Rfq, type Bid, type RfqItem } from "@prisma/client";
import { db } from "@/lib/db";
import { countryCodes } from "@/lib/countries";
import type { Rates } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { site } from "@/config/site";
import { bidValue, isOpenForBids, landed } from "@/lib/tender";
import { touchCrmSafe } from "@/lib/crm";
import { emit } from "@/lib/webhooks";
import { OFFERED_PAYMENTS, type PaymentMethod } from "@/lib/pricing";
import { DELIVERY_BY } from "@/lib/lots";

const pos = z.coerce.number().positive();

export const rfqSchema = z.object({
  title: z.string().trim().min(5).max(200),
  description: z.string().trim().max(8000).optional(),
  categoryId: z.string().optional(),
  productId: z.string().optional(),
  quantity: pos,
  unit: z.string().trim().min(1).max(20),
  destination: z.string().trim().min(2).max(120),
  destCountry: z.string().refine((c) => countryCodes.includes(c)),
  targetPrice: pos.optional(),
  currency: z.string().refine((c) => (site.currencies as readonly string[]).includes(c)),
  format: z.enum(RfqFormat),
  direction: z.enum(RfqDirection).default("BUY"),
  incoterms: z.array(z.enum(Incoterm)),
  closesInDays: z.coerce.number().int().min(1).max(90),
  verifiedOnly: z.boolean(),
  // Old ymy.ru lot terms; all optional so the API stays compatible.
  hot: z.boolean().default(false),
  oneOff: z.boolean().default(false),
  priceStep: pos.optional(),
  paymentMethod: z.enum(OFFERED_PAYMENTS as [PaymentMethod, ...PaymentMethod[]]).optional(),
  deliveryBy: z.enum(DELIVERY_BY).optional(),
  requirements: z.string().trim().max(8000).optional(),
  items: z.array(z.object({ name: z.string().trim().min(2).max(200), quantity: pos, unit: z.string().trim().min(1).max(20), description: z.string().trim().max(2000).optional() })).max(100).default([]),
  docs: z.array(z.object({ title: z.string().trim().max(120), url: z.url({ protocol: /^https?$/ }) })).max(20).default([]),
  // Long-term contract schedule.
  deliveries: z.coerce.number().int().min(1).max(120).optional(),
  deliveryEvery: z.coerce.number().int().min(1).max(365).optional(),
  firstDelivery: z.iso.date().optional(),
});

export const bidSchema = z.object({
  unitPrice: pos,
  currency: z.string().refine((c) => (site.currencies as readonly string[]).includes(c)),
  incoterm: z.enum(Incoterm),
  leadTimeDays: z.coerce.number().int().min(0).max(730),
  paymentTerms: z.string().trim().min(2).max(300),
  originCountry: z.string().refine((c) => countryCodes.includes(c)),
  note: z.string().trim().max(2000).optional(),
  // Part of the lot only (sealed requests); empty = the whole lot.
  quantity: pos.optional(),
  // Prices per position of a multi-position lot.
  items: z.array(z.object({ itemId: z.string(), price: pos, quantity: pos })).max(100).default([]),
  deliveryOptions: z.array(
    z.object({ mode: z.enum(["SEA", "RAIL", "AIR", "ROAD", "MULTIMODAL"]), price: z.coerce.number().min(0), days: z.coerce.number().int().min(0).max(365), via: z.string().trim().max(120).optional() }),
  ),
});

export type BidInput = z.infer<typeof bidSchema>;

export type BidError = "closed" | "auctionStep" | "aboveStart" | "belowStart" | "auctionFull" | "badItems" | "tooMuch";

/**
 * Shared by the web form and the API: auction rules, upsert, CRM capture and the owner's webhook.
 * Buying (reverse auction): the first bid may not exceed the start price, each next one beats the
 * best landed price by the step. Selling: bids start at the start price and go up by the step.
 */
export async function placeBid(supplierId: string, lot: Pick<Rfq, "id" | "buyerId" | "title">, d: BidInput): Promise<{ error?: BidError; bid?: Bid }> {
  const rates = await getRates();
  // The lot row is locked while the bid is checked against the best price and written: two bids sent at the same
  // moment are judged one after the other, and one that arrives after the deadline is refused.
  const res = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Rfq" WHERE id = ${lot.id} FOR UPDATE`;
    const rfq = await tx.rfq.findUnique({ where: { id: lot.id }, include: { bids: true, items: true } });
    if (!rfq || !isOpenForBids(rfq)) return { error: "closed" as const };
    return writeBid(tx, supplierId, rfq, d, rates);
  });
  if (!res.bid) return res;
  // System notes are stored as "key|details" and rendered in the reader's language.
  await touchCrmSafe(supplierId, lot.buyerId, "bid", "PROPOSAL", `bidSent|${lot.title}`);
  await touchCrmSafe(lot.buyerId, supplierId, "bid", "PROPOSAL", `bidReceived|${lot.title}`);
  await emit([lot.buyerId], "bid.received", { rfqId: lot.id, bidId: res.bid.id, supplierId });
  return res;
}

async function writeBid(tx: Prisma.TransactionClient, supplierId: string, rfq: Rfq & { bids: Bid[]; items: RfqItem[] }, d: BidInput, rates: Rates): Promise<{ error?: BidError; bid?: Bid }> {
  const Q = Number(rfq.quantity);
  const items = rfq.items.length ? d.items : [];
  for (const i of items) {
    const it = rfq.items.find((x) => x.id === i.itemId);
    if (!it) return { error: "badItems" };
    if (i.quantity > Number(it.quantity) + 1e-9) return { error: "tooMuch" };
  }
  if (rfq.items.length && d.items.length && new Set(items.map((i) => i.itemId)).size !== items.length) return { error: "badItems" };
  if (d.quantity != null && d.quantity > Q + 1e-9) return { error: "tooMuch" };
  // With positions the bid's unit price is the goods value per lot unit of what it covers.
  const probe = { ...d, unitPrice: d.unitPrice, items: items as unknown as Prisma.JsonValue, quantity: d.quantity ?? null };
  const value = bidValue(probe, { quantity: Q, currency: d.currency, items: rfq.items }, rates);
  const unitPrice = items.length ? value.goodsTotal / Math.max(Q * value.coverage, 1e-9) : d.unitPrice;

  if (rfq.format === "OPEN_AUCTION") {
    if (!value.full) return { error: "auctionFull" };
    const others = rfq.bids.filter((b) => b.supplierId !== supplierId && b.status === "ACTIVE");
    const start = rfq.targetPrice != null ? Number(rfq.targetPrice) : null;
    const step = rfq.priceStep != null ? Number(rfq.priceStep) : null;
    if (rfq.direction === "SELL") {
      const mine = landed({ ...d, unitPrice }, rfq.currency, rates).goods;
      if (others.length) {
        const best = Math.max(...others.map((b) => landed(b, rfq.currency, rates).goods));
        if (mine < (step != null ? best + step : best * 1.005) - 1e-9) return { error: "auctionStep" };
      } else if (start != null && mine < start - 1e-9) return { error: "belowStart" };
    } else {
      const mine = landed({ ...d, unitPrice }, rfq.currency, rates).perUnit;
      if (others.length) {
        const best = Math.min(...others.map((b) => landed(b, rfq.currency, rates).perUnit));
        if (mine > (step != null ? best - step : best * 0.995) + 1e-9) return { error: "auctionStep" };
      } else if (start != null && mine > start + 1e-9) return { error: "aboveStart" };
    }
  }
  const data = {
    unitPrice: new Prisma.Decimal(unitPrice.toFixed(4)),
    currency: d.currency,
    incoterm: d.incoterm,
    leadTimeDays: d.leadTimeDays,
    paymentTerms: d.paymentTerms,
    originCountry: d.originCountry,
    note: d.note ?? null,
    quantity: !items.length && d.quantity != null && d.quantity < Q - 1e-9 ? new Prisma.Decimal(d.quantity) : null,
    items: items.length ? (items as Prisma.InputJsonValue) : Prisma.DbNull,
    deliveryOptions: d.deliveryOptions.map((o) => ({ ...o, by: "supplier" })),
    status: "ACTIVE" as const,
  };
  const bid = await tx.bid.upsert({
    where: { rfqId_supplierId: { rfqId: rfq.id, supplierId } },
    create: { ...data, rfqId: rfq.id, supplierId },
    update: data,
  });
  return { bid };
}
