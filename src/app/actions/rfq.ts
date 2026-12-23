"use server";
import { urlKey } from "@/lib/slug";
import { entitySlug } from "@/lib/slug";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { MARKET_TAG } from "@/lib/goods";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { getRates } from "@/lib/queries";
import { convert } from "@/lib/money";
import { bidItems, bidValue, isOpenForBids } from "@/lib/tender";
import { bidSchema, placeBid, rfqSchema } from "@/lib/bids";
import { emit } from "@/lib/webhooks";
import { touchCrmSafe } from "@/lib/crm";

export type RfqFormState = {
  error?: "invalid" | "unauthorized" | "notSeller" | "closed" | "ownRfq" | "notVerified" | "auctionStep" | "aboveStart" | "belowStart" | "auctionFull" | "badItems" | "tooMuch";
  issues?: string[];
  saved?: boolean;
};

const SELLER_TYPES = ["MANUFACTURER", "SUPPLIER", "PLATFORM"];
const opt = (formData: FormData, k: string) => {
  const v = String(formData.get(k) ?? "").trim();
  return v === "" ? undefined : v;
};

/** Parallel repeated fields (row inputs) zipped into objects. */
function rows<K extends string>(formData: FormData, keys: K[]): Record<K, string>[] {
  const cols = keys.map((k) => formData.getAll(k).map((v) => String(v).trim()));
  const n = Math.max(0, ...cols.map((c) => c.length));
  return Array.from({ length: n }, (_, i) => Object.fromEntries(keys.map((k, j) => [k, cols[j][i] ?? ""])) as Record<K, string>);
}

async function companyOf(lang: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships[0];
  if (!m) redirect(`/${lang}/register`);
  return { user, company: m.company };
}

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
    direction: formData.get("direction") || "BUY",
    incoterms: formData.getAll("incoterms").map(String),
    closesInDays: formData.get("closesInDays"),
    verifiedOnly: formData.get("verifiedOnly") === "on",
    hot: formData.get("hot") === "on",
    oneOff: formData.get("oneOff") === "on",
    priceStep: opt(formData, "priceStep"),
    paymentMethod: opt(formData, "paymentMethod"),
    deliveryBy: opt(formData, "deliveryBy"),
    requirements: opt(formData, "requirements"),
    items: rows(formData, ["iName", "iQty", "iUnit", "iDesc"]).filter((r) => r.iName).map((r) => ({ name: r.iName, quantity: r.iQty, unit: r.iUnit || String(formData.get("unit")), description: r.iDesc || undefined })),
    docs: rows(formData, ["docTitle", "docUrl"]).filter((r) => r.docUrl).map((r) => ({ title: r.docTitle || r.docUrl, url: r.docUrl })),
    deliveries: opt(formData, "deliveries"),
    deliveryEvery: opt(formData, "deliveryEvery"),
    firstDelivery: opt(formData, "firstDelivery"),
  });
  if (!parsed.success) return { error: "invalid", issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const d = parsed.data;
  const rfq = await db.rfq.create({
    data: {
      buyerId: company.id,
      slug: entitySlug(d.title),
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
      direction: d.direction,
      incoterms: d.incoterms,
      closesAt: new Date(Date.now() + d.closesInDays * 86_400_000),
      verifiedOnly: d.verifiedOnly,
      hot: d.hot,
      oneOff: d.oneOff,
      priceStep: d.priceStep ? new Prisma.Decimal(d.priceStep) : null,
      paymentMethod: d.paymentMethod,
      deliveryBy: d.deliveryBy,
      ...(d.format === "LONG_TERM" ? { deliveries: d.deliveries ?? 12, deliveryEvery: d.deliveryEvery ?? 30, firstDelivery: d.firstDelivery ? new Date(d.firstDelivery) : null } : {}),
      requirements: d.requirements,
      docs: d.docs.length ? d.docs : undefined,
      items: { create: d.items.map((i, n) => ({ sort: n, name: i.name, quantity: new Prisma.Decimal(i.quantity), unit: i.unit, description: i.description })) },
    },
  });
  updateTag(MARKET_TAG); // the public list is a cached read
  redirect(`/${lang}/rfq/${urlKey(rfq)}`);
}

export async function submitBid(_prev: RfqFormState, formData: FormData): Promise<RfqFormState> {
  const lang = hasLocale(String(formData.get("lang"))) ? String(formData.get("lang")) : "en";
  const { company } = await companyOf(lang);
  const rfq = await db.rfq.findUnique({ where: { id: String(formData.get("rfqId")) }, include: { bids: true, items: true } });
  if (!rfq) return { error: "invalid" };
  // Selling lots take bids from any company; buying lots only from sellers.
  if (rfq.direction === "BUY" && !SELLER_TYPES.includes(company.type)) return { error: "notSeller" };
  if (!isOpenForBids(rfq)) return { error: "closed" };
  if (rfq.buyerId === company.id) return { error: "ownRfq" };
  if (rfq.verifiedOnly && !company.verified) return { error: "notVerified" };

  const modes = formData.getAll("dMode").map(String);
  const prices = formData.getAll("dPrice").map(String);
  const daysL = formData.getAll("dDays").map(String);
  const vias = formData.getAll("dVia").map(String);
  const parsed = bidSchema.safeParse({
    currency: formData.get("currency"),
    incoterm: formData.get("incoterm"),
    leadTimeDays: formData.get("leadTimeDays"),
    paymentTerms: formData.get("paymentTerms"),
    originCountry: formData.get("originCountry"),
    note: opt(formData, "note"),
    quantity: opt(formData, "quantity"),
    items: formData
      .getAll("itemId")
      .map(String)
      .map((itemId) => ({ itemId, price: opt(formData, `iPrice_${itemId}`), quantity: opt(formData, `iQty_${itemId}`) }))
      .filter((i) => i.price && i.quantity),
    unitPrice: formData.get("unitPrice") || (formData.getAll("itemId").length ? "1" : undefined),
    deliveryOptions: modes
      .map((mode, i) => ({ mode, price: prices[i], days: daysL[i] || 0, via: vias[i]?.trim() || undefined }))
      .filter((o) => String(o.price ?? "").trim() !== ""),
  });
  if (!parsed.success) return { error: "invalid", issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const res = await placeBid(company.id, rfq, parsed.data);
  if (res.error) return { error: res.error };
  revalidatePath(`/${lang}/rfq/${urlKey(rfq)}`);
  return { saved: true };
}

export async function withdrawBid(formData: FormData) {
  const lang = String(formData.get("lang") ?? "en");
  const { company } = await companyOf(lang);
  const rfqId = String(formData.get("rfqId"));
  await db.bid.updateMany({ where: { rfqId, supplierId: company.id, status: "ACTIVE" }, data: { status: "WITHDRAWN" } });
  redirect(`/${lang}/rfq/${rfqId}`);
}

/** Quantity already awarded per lot position (or for the whole lot) in deals that are not cancelled. */
async function awardedQty(tx: Prisma.TransactionClient, rfqId: string) {
  const items = await tx.dealItem.findMany({ where: { deal: { rfqId, status: { not: "CANCELLED" } } } });
  const by = new Map<string, number>();
  for (const i of items) by.set(i.rfqItemId ?? "lot", (by.get(i.rfqItemId ?? "lot") ?? 0) + Number(i.quantity));
  return by;
}

/**
 * The lot owner picks a winning bid and a deal opens with the offered positions and quantities.
 * A bid for part of the lot leaves the rest open for other offers; once all of it is awarded
 * the lot is closed as awarded. On a selling lot the owner is the seller and the bidder buys.
 */
export async function awardBid(formData: FormData) {
  const lang = String(formData.get("lang") ?? "en");
  const { company } = await companyOf(lang);
  const bid = await db.bid.findUnique({ where: { id: String(formData.get("bidId")) }, include: { rfq: { include: { items: true } } } });
  if (!bid || bid.rfq.buyerId !== company.id || bid.status !== "ACTIVE" || !["OPEN", "CLOSED"].includes(bid.rfq.status)) {
    redirect(`/${lang}/account/rfqs`);
  }
  const rfq = bid.rfq;
  const rates = await getRates();
  const v = bidValue(bid, rfq, rates);
  const Q = Number(rfq.quantity);
  const selling = rfq.direction === "SELL";
  const its = bidItems(bid.items);
  const lines = rfq.items.length && its.length
    ? its.map((i) => {
        const it = rfq.items.find((x) => x.id === i.itemId)!;
        return { rfqItemId: it.id, name: { en: it.name }, quantity: i.quantity, unit: it.unit, price: convert(i.price, bid.currency, rfq.currency, rates) };
      })
    : [{ rfqItemId: null, name: { en: rfq.title }, quantity: Q * v.coverage, unit: rfq.unit, price: v.goods }];
  const deal = await db.$transaction(async (tx) => {
    // The lot is locked, so two clicks or two winners at once cannot open two deals for the same goods.
    await tx.$queryRaw`SELECT id FROM "Rfq" WHERE id = ${rfq.id} FOR UPDATE`;
    // What earlier awards left: a bid larger than the rest is not taken, the supplier has to agree to a smaller one first.
    const taken = await awardedQty(tx, rfq.id);
    const need = (id: string | null) => (id ? Number(rfq.items.find((x) => x.id === id)?.quantity ?? 0) : Q);
    if (lines.some((l) => (taken.get(l.rfqItemId ?? "lot") ?? 0) + l.quantity > need(l.rfqItemId) * (1 + 1e-6))) return "tooMuch" as const;
    const won = await tx.bid.updateMany({ where: { id: bid.id, status: "ACTIVE", rfq: { status: { in: ["OPEN", "CLOSED"] } } }, data: { status: "WON" } });
    if (won.count !== 1) return null;
    const d = await tx.deal.create({
      data: {
        rfqId: rfq.id,
        bidId: bid.id,
        buyerId: selling ? bid.supplierId : company.id,
        sellerId: selling ? company.id : bid.supplierId,
        goodsTotal: new Prisma.Decimal(v.goodsTotal.toFixed(2)),
        freight: !selling && v.option ? new Prisma.Decimal(v.freightTotal.toFixed(2)) : null,
        currency: rfq.currency,
        incoterm: bid.incoterm,
        paymentMethod: rfq.paymentMethod,
        deliveryMethod: rfq.deliveryBy === "BUYER" ? "PICKUP" : rfq.deliveryBy === "CARRIER" ? "CARRIER" : rfq.deliveryBy === "SUPPLIER" ? "SUPPLIER" : null,
        items: {
          create: lines.map((l) => ({ rfqItemId: l.rfqItemId, name: l.name, quantity: new Prisma.Decimal(l.quantity.toFixed(3)), unit: l.unit, price: new Prisma.Decimal(l.price.toFixed(4)) })),
        },
      },
    });
    // Long-term contract: the awarded volume is split into the lot's delivery schedule.
    if (rfq.format === "LONG_TERM") {
      const n = rfq.deliveries ?? 12;
      const every = rfq.deliveryEvery ?? 30;
      const first = rfq.firstDelivery ?? new Date(Date.now() + every * 86_400_000);
      const qty = lines.reduce((a, l) => a + l.quantity, 0);
      const r = (v: number, k: number) => Math.round(v * 10 ** k) / 10 ** k;
      await tx.dealShipment.createMany({
        data: Array.from({ length: n }, (_, k) => ({
          dealId: d.id,
          seq: k + 1,
          dueDate: new Date(first.getTime() + k * every * 86_400_000),
          // The last delivery takes the rounding rest, so the schedule sums to the contract.
          quantity: new Prisma.Decimal(k < n - 1 ? r(qty / n, 3) : r(qty - r(qty / n, 3) * (n - 1), 3)),
          amount: new Prisma.Decimal(k < n - 1 ? r(v.goodsTotal / n, 2) : r(v.goodsTotal - r(v.goodsTotal / n, 2) * (n - 1), 2)),
        })),
      });
    }
    // Is the whole lot awarded now?
    const got = await awardedQty(tx, rfq.id);
    const done = rfq.items.length
      ? rfq.items.every((it) => (got.get(it.id) ?? 0) + 1e-6 >= Number(it.quantity))
      : (got.get("lot") ?? 0) + 1e-6 >= Q;
    if (done) {
      await tx.bid.updateMany({ where: { rfqId: rfq.id, status: "ACTIVE" }, data: { status: "LOST" } });
      await tx.rfq.update({ where: { id: rfq.id }, data: { status: "AWARDED" } });
    }
    return d;
  });
  if (deal === "tooMuch") redirect(`/${lang}/rfq/${rfq.id}?err=remainder`);
  if (!deal) redirect(`/${lang}/account/rfqs`);
  await touchCrmSafe(company.id, bid.supplierId, "deal", "NEGOTIATION", `awarded|${rfq.title}`);
  await touchCrmSafe(bid.supplierId, company.id, "deal", "NEGOTIATION", `won|${rfq.title}`);
  await emit([bid.supplierId], "bid.awarded", { rfqId: rfq.id, bidId: bid.id, dealId: deal.id });
  await emit([company.id, bid.supplierId], "deal.status_changed", { dealId: deal.id, status: deal.status });
  const losers = await db.bid.findMany({ where: { rfqId: rfq.id, status: "LOST" } });
  for (const l of losers) await touchCrmSafe(l.supplierId, company.id, "bid", "LOST", `lost|${rfq.title}`);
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

/**
 * Repeat a purchase: the lot behind a deal is published again with the same goods, positions, terms and
 * schedule, open for new bids for as long as the original was.
 */
export async function repeatRfq(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) }, include: { rfq: { include: { items: true } } } });
  const r = deal?.rfq;
  if (!r || !company || r.buyerId !== company.id) redirect(`/${lang}/account/deals`);
  const days = Math.max(1, Math.min(90, Math.round((r.closesAt.getTime() - r.createdAt.getTime()) / 86_400_000)));
  const copy = await db.rfq.create({
    data: {
      buyerId: r.buyerId, slug: entitySlug(r.title), title: r.title, description: r.description, categoryId: r.categoryId, productId: r.productId,
      quantity: r.quantity, unit: r.unit, destination: r.destination, destCountry: r.destCountry, targetPrice: r.targetPrice,
      currency: r.currency, format: r.format, direction: r.direction, incoterms: r.incoterms, verifiedOnly: r.verifiedOnly,
      closesAt: new Date(Date.now() + days * 86_400_000), hot: r.hot, oneOff: r.oneOff, priceStep: r.priceStep,
      paymentMethod: r.paymentMethod, deliveryBy: r.deliveryBy, requirements: r.requirements, docs: r.docs ?? Prisma.DbNull,
      deliveries: r.deliveries, deliveryEvery: r.deliveryEvery, firstDelivery: null,
      items: { create: r.items.map((i) => ({ sort: i.sort, name: i.name, quantity: i.quantity, unit: i.unit, description: i.description })) },
    },
  });
  revalidatePath(`/${lang}/rfq`);
  updateTag(MARKET_TAG);
  redirect(`/${lang}/rfq/${urlKey(copy)}`);
}
