"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { getRates } from "@/lib/queries";
import { isOpenForBids, landed } from "@/lib/tender";
import { bidSchema, placeBid, rfqSchema } from "@/lib/bids";
import { emit } from "@/lib/webhooks";
import { touchCrmSafe } from "@/lib/crm";

export type RfqFormState = { error?: "invalid" | "unauthorized" | "notSeller" | "closed" | "ownRfq" | "notVerified" | "auctionStep"; issues?: string[]; saved?: boolean };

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
      hot: d.hot,
      oneOff: d.oneOff,
      priceStep: d.priceStep ? new Prisma.Decimal(d.priceStep) : null,
      paymentMethod: d.paymentMethod,
      deliveryBy: d.deliveryBy,
      requirements: d.requirements,
      docs: d.docs.length ? d.docs : undefined,
      items: { create: d.items.map((i, n) => ({ sort: n, name: i.name, quantity: new Prisma.Decimal(i.quantity), unit: i.unit, description: i.description })) },
    },
  });
  redirect(`/${lang}/rfq/${rfq.id}`);
}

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
  const res = await placeBid(company.id, rfq, parsed.data);
  if (res.error) return { error: res.error };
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
  await emit([bid.supplierId], "bid.awarded", { rfqId: bid.rfqId, bidId: bid.id, dealId: deal.id });
  await emit([company.id, bid.supplierId], "deal.status_changed", { dealId: deal.id, status: deal.status });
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
