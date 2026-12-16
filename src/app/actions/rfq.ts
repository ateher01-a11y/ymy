"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Incoterm, Prisma, RfqFormat } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { countryCodes } from "@/lib/countries";
import { hasLocale } from "@/lib/i18n";
import { getRates } from "@/lib/queries";
import { site } from "@/config/site";
import { isOpenForBids, landed } from "@/lib/tender";
import { touchCrmSafe } from "@/lib/crm";

export type RfqFormState = { error?: "invalid" | "unauthorized" | "notSeller" | "closed" | "ownRfq" | "notVerified" | "auctionStep"; issues?: string[]; saved?: boolean };

const SELLER_TYPES = ["MANUFACTURER", "SUPPLIER", "PLATFORM"];
const pos = z.coerce.number().positive();
const opt = (formData: FormData, k: string) => {
  const v = String(formData.get(k) ?? "").trim();
  return v === "" ? undefined : v;
};

async function companyOf(lang: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships[0];
  if (!m) redirect(`/${lang}/register`);
  return { user, company: m.company };
}

const rfqSchema = z.object({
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
});

export async function createRfq(_prev: RfqFormState, formData: FormData): Promise<RfqFormState> {
  const lang = hasLocale(String(formData.get("lang"))) ? String(formData.get("lang")) : "en";
  const { company } = await companyOf(lang);
  const parsed = rfqSchema.safeParse({
    title: formData.get("title"),
    description: opt(formData, "description"),
    categoryId: opt(formData, "categoryId"),
    productId: opt(formData, "productId"),
    quantity: formData.get("quantity"),
    unit: formData.get("unit"),
    destination: formData.get("destination"),
    destCountry: formData.get("destCountry"),
    targetPrice: opt(formData, "targetPrice"),
    currency: formData.get("currency"),
    format: formData.get("format"),
    incoterms: formData.getAll("incoterms").map(String),
    closesInDays: formData.get("closesInDays"),
    verifiedOnly: formData.get("verifiedOnly") === "on",
  });
  if (!parsed.success) return { error: "invalid", issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const d = parsed.data;
  const rfq = await db.rfq.create({
    data: {
      buyerId: company.id,
      title: d.title,
      description: d.description,
      categoryId: d.categoryId,
      productId: d.productId,
      quantity: new Prisma.Decimal(d.quantity),
      unit: d.unit,
      destination: d.destination,
      destCountry: d.destCountry,
      targetPrice: d.targetPrice ? new Prisma.Decimal(d.targetPrice) : null,
      currency: d.currency,
      format: d.format,
      incoterms: d.incoterms,
      closesAt: new Date(Date.now() + d.closesInDays * 86_400_000),
      verifiedOnly: d.verifiedOnly,
    },
  });
  redirect(`/${lang}/rfq/${rfq.id}`);
}

const bidSchema = z.object({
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

export async function submitBid(_prev: RfqFormState, formData: FormData): Promise<RfqFormState> {
  const lang = hasLocale(String(formData.get("lang"))) ? String(formData.get("lang")) : "en";
  const { company } = await companyOf(lang);
  if (!SELLER_TYPES.includes(company.type)) return { error: "notSeller" };
  const rfq = await db.rfq.findUnique({ where: { id: String(formData.get("rfqId")) }, include: { bids: true } });
  if (!rfq) return { error: "invalid" };
  if (!isOpenForBids(rfq)) return { error: "closed" };
  if (rfq.buyerId === company.id) return { error: "ownRfq" };
  if (rfq.verifiedOnly && !company.verified) return { error: "notVerified" };

  const modes = formData.getAll("dMode").map(String);
  const prices = formData.getAll("dPrice").map(String);
  const daysL = formData.getAll("dDays").map(String);
  const vias = formData.getAll("dVia").map(String);
  const parsed = bidSchema.safeParse({
    unitPrice: formData.get("unitPrice"),
    currency: formData.get("currency"),
    incoterm: formData.get("incoterm"),
    leadTimeDays: formData.get("leadTimeDays"),
    paymentTerms: formData.get("paymentTerms"),
    originCountry: formData.get("originCountry"),
    note: opt(formData, "note"),
    deliveryOptions: modes
      .map((mode, i) => ({ mode, price: prices[i], days: daysL[i] || 0, via: vias[i]?.trim() || undefined }))
      .filter((o) => String(o.price ?? "").trim() !== ""),
  });
  if (!parsed.success) return { error: "invalid", issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const d = parsed.data;

  // Open reverse auction: a new bid must beat the current best landed price by at least 0.5%.
  if (rfq.format === "OPEN_AUCTION") {
    const rates = await getRates();
    const others = rfq.bids.filter((b) => b.supplierId !== company.id && b.status === "ACTIVE");
    if (others.length) {
      const best = Math.min(...others.map((b) => landed(b, rfq.currency, rates).perUnit));
      const mine = landed({ ...d, deliveryOptions: d.deliveryOptions }, rfq.currency, rates).perUnit;
      if (mine > best * 0.995) return { error: "auctionStep" };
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
  await db.bid.upsert({
    where: { rfqId_supplierId: { rfqId: rfq.id, supplierId: company.id } },
    create: { ...data, rfqId: rfq.id, supplierId: company.id },
    update: data,
  });
  // System notes are stored as "key|details" and rendered in the reader's language.
  await touchCrmSafe(company.id, rfq.buyerId, "bid", "PROPOSAL", `bidSent|${rfq.title}`);
  await touchCrmSafe(rfq.buyerId, company.id, "bid", "PROPOSAL", `bidReceived|${rfq.title}`);
  revalidatePath(`/${lang}/rfq/${rfq.id}`);
  return { saved: true };
}

export async function withdrawBid(formData: FormData) {
  const lang = String(formData.get("lang") ?? "en");
  const { company } = await companyOf(lang);
  const rfqId = String(formData.get("rfqId"));
  await db.bid.updateMany({ where: { rfqId, supplierId: company.id, status: "ACTIVE" }, data: { status: "WITHDRAWN" } });
  redirect(`/${lang}/rfq/${rfqId}`);
}

/** The buyer picks a winning bid: tender is awarded and a deal is opened with the landed totals. */
export async function awardBid(formData: FormData) {
  const lang = String(formData.get("lang") ?? "en");
  const { company } = await companyOf(lang);
  const bid = await db.bid.findUnique({ where: { id: String(formData.get("bidId")) }, include: { rfq: true } });
  if (!bid || bid.rfq.buyerId !== company.id || bid.status !== "ACTIVE" || !["OPEN", "CLOSED"].includes(bid.rfq.status)) {
    redirect(`/${lang}/account/rfqs`);
  }
  const rates = await getRates();
  const cost = landed(bid, bid.rfq.currency, rates);
  const qty = Number(bid.rfq.quantity);
  const deal = await db.$transaction(async (tx) => {
    await tx.bid.updateMany({ where: { rfqId: bid.rfqId, id: { not: bid.id }, status: "ACTIVE" }, data: { status: "LOST" } });
    await tx.bid.update({ where: { id: bid.id }, data: { status: "WON" } });
    await tx.rfq.update({ where: { id: bid.rfqId }, data: { status: "AWARDED" } });
    return tx.deal.create({
      data: {
        rfqId: bid.rfqId,
        bidId: bid.id,
        buyerId: company.id,
        sellerId: bid.supplierId,
        goodsTotal: new Prisma.Decimal((cost.goods * qty).toFixed(2)),
        freight: cost.option ? new Prisma.Decimal((cost.freight * qty).toFixed(2)) : null,
        currency: bid.rfq.currency,
        incoterm: bid.incoterm,
      },
    });
  });
  await touchCrmSafe(company.id, bid.supplierId, "deal", "NEGOTIATION", `awarded|${bid.rfq.title}`);
  await touchCrmSafe(bid.supplierId, company.id, "deal", "NEGOTIATION", `won|${bid.rfq.title}`);
  const losers = await db.bid.findMany({ where: { rfqId: bid.rfqId, status: "LOST" } });
  for (const l of losers) await touchCrmSafe(l.supplierId, company.id, "bid", "LOST", `lost|${bid.rfq.title}`);
  redirect(`/${lang}/deals/${deal.id}`);
}

export async function closeRfq(formData: FormData) {
  const lang = String(formData.get("lang") ?? "en");
  const { company } = await companyOf(lang);
  const id = String(formData.get("rfqId"));
  const status = formData.get("cancel") ? "CANCELLED" : "CLOSED";
  await db.rfq.updateMany({ where: { id, buyerId: company.id, status: "OPEN" }, data: { status } });
  redirect(`/${lang}/rfq/${id}`);
}
