import "server-only";
import { z } from "zod";
import { Incoterm, Prisma, RfqFormat, type Rfq, type Bid } from "@prisma/client";
import { db } from "@/lib/db";
import { countryCodes } from "@/lib/countries";
import { getRates } from "@/lib/queries";
import { site } from "@/config/site";
import { landed } from "@/lib/tender";
import { touchCrmSafe } from "@/lib/crm";
import { emit } from "@/lib/webhooks";
import { PAYMENT_METHODS } from "@/lib/pricing";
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
  incoterms: z.array(z.enum(Incoterm)),
  closesInDays: z.coerce.number().int().min(1).max(90),
  verifiedOnly: z.boolean(),
  // Old ymy.ru lot terms; all optional so the API stays compatible.
  hot: z.boolean().default(false),
  oneOff: z.boolean().default(false),
  priceStep: pos.optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  deliveryBy: z.enum(DELIVERY_BY).optional(),
  requirements: z.string().trim().max(8000).optional(),
  items: z.array(z.object({ name: z.string().trim().min(2).max(200), quantity: pos, unit: z.string().trim().min(1).max(20), description: z.string().trim().max(2000).optional() })).max(100).default([]),
  docs: z.array(z.object({ title: z.string().trim().max(120), url: z.url({ protocol: /^https?$/ }) })).max(20).default([]),
});

export const bidSchema = z.object({
  unitPrice: pos,
  currency: z.string().refine((c) => (site.currencies as readonly string[]).includes(c)),
  incoterm: z.enum(Incoterm),
  leadTimeDays: z.coerce.number().int().min(0).max(730),
  paymentTerms: z.string().trim().min(2).max(300),
  originCountry: z.string().refine((c) => countryCodes.includes(c)),
  note: z.string().trim().max(2000).optional(),
  deliveryOptions: z.array(
    z.object({ mode: z.enum(["SEA", "RAIL", "AIR", "ROAD", "MULTIMODAL"]), price: z.coerce.number().min(0), days: z.coerce.number().int().min(0).max(365), via: z.string().trim().max(120).optional() }),
  ),
});

export type BidInput = z.infer<typeof bidSchema>;

/** Shared by the web form and the API: auction rule, upsert, CRM capture and the buyer's webhook. */
export async function placeBid(supplierId: string, rfq: Rfq & { bids: Bid[] }, d: BidInput): Promise<{ error?: "auctionStep"; bid?: Bid }> {
  // Open reverse auction: a new bid must beat the current best landed price by the lot's price step
  // (or by 0.5% when the customer set no step).
  if (rfq.format === "OPEN_AUCTION") {
    const rates = await getRates();
    const others = rfq.bids.filter((b) => b.supplierId !== supplierId && b.status === "ACTIVE");
    if (others.length) {
      const best = Math.min(...others.map((b) => landed(b, rfq.currency, rates).perUnit));
      const mine = landed({ ...d, deliveryOptions: d.deliveryOptions }, rfq.currency, rates).perUnit;
      const limit = rfq.priceStep != null ? best - Number(rfq.priceStep) + 1e-9 : best * 0.995;
      if (mine > limit) return { error: "auctionStep" };
    }
  }
  const data = {
    unitPrice: new Prisma.Decimal(d.unitPrice),
    currency: d.currency,
    incoterm: d.incoterm,
    leadTimeDays: d.leadTimeDays,
    paymentTerms: d.paymentTerms,
    originCountry: d.originCountry,
    note: d.note ?? null,
    deliveryOptions: d.deliveryOptions.map((o) => ({ ...o, by: "supplier" })),
    status: "ACTIVE" as const,
  };
  const bid = await db.bid.upsert({
    where: { rfqId_supplierId: { rfqId: rfq.id, supplierId } },
    create: { ...data, rfqId: rfq.id, supplierId },
    update: data,
  });
  // System notes are stored as "key|details" and rendered in the reader's language.
  await touchCrmSafe(supplierId, rfq.buyerId, "bid", "PROPOSAL", `bidSent|${rfq.title}`);
  await touchCrmSafe(rfq.buyerId, supplierId, "bid", "PROPOSAL", `bidReceived|${rfq.title}`);
  await emit([rfq.buyerId], "bid.received", { rfqId: rfq.id, bidId: bid.id, supplierId });
  return { bid };
}
