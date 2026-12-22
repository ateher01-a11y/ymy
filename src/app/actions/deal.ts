"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DocKind, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { touchCrmSafe } from "@/lib/crm";
import { canAdvance, canCancel, canDispute, costsEditable, costsProposable, dealTotal, freightMissing, nextStatus, type Side } from "@/lib/deal";
import { commissionRate } from "@/lib/settings";
import { getRates } from "@/lib/queries";
import { convert, type Rates } from "@/lib/money";
import { releaseStock } from "@/lib/deal-stock";
import { contractHash } from "@/lib/contract";
import { ARBITRATION } from "@/lib/landed-cost";
import { dealStatusEvent } from "@/lib/webhooks";

/** Loads the deal for the signed-in user and tells which side of it they are on. */
async function dealFor(fd: FormData, o: { waiting?: boolean } = {}) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) } });
  if (!deal || !company || (deal.buyerId !== company.id && deal.sellerId !== company.id)) redirect(`/${lang}/account/deals`);
  const side: Side = deal.buyerId === company.id ? "buyer" : "seller";
  const back = `/${lang}/deals/${deal.id}`;
  // Until the buyer's manager decides, the seller does not know about the order and the buyer can only withdraw it.
  if (deal.approval) {
    if (side === "seller") redirect(`/${lang}/account/deals`);
    if (!o.waiting) fail(back, "approval");
  }
  return { lang, user, company, deal, side, back };
}

/** Stops a transaction and sends the user back with a reason. */
class Stop extends Error {
  constructor(public reason: string) {
    super(reason);
  }
}
const fail = (back: string, reason: string) => redirect(`${back}?err=${reason}`);

/**
 * Takes the deal's quantities off the seller's stock when the contract is agreed. What the stock
 * cannot cover comes from production, and only the seller can agree to that.
 */
async function reserveStock(tx: Prisma.TransactionClient, dealId: string, sellerAgreesProduction: boolean) {
  const items = await tx.dealItem.findMany({ where: { dealId, productId: { not: null } } });
  for (const i of items) {
    const [row] = await tx.$queryRaw<{ stock: Prisma.Decimal | null }[]>`SELECT stock FROM "Product" WHERE id = ${i.productId} FOR UPDATE`;
    if (!row || row.stock == null) continue; // the seller does not track stock for this product
    const qty = Number(i.quantity);
    const take = Math.max(0, Math.min(Number(row.stock), qty));
    if (qty - take > 1e-9 && !sellerAgreesProduction) throw new Stop("overStock");
    if (take > 0) await tx.$executeRaw`UPDATE "Product" SET stock = stock - ${take}, "stockUpdatedAt" = now() WHERE id = ${i.productId}`;
    await tx.dealItem.update({ where: { id: i.id }, data: { fromStock: take } });
  }
}

/** Money in escrow, or already received by the seller directly. */
async function moneyOf(dealId: string) {
  const ps = await db.payment.findMany({ where: { dealId } });
  const sum = (st: string[]) => ps.filter((p) => st.includes(p.status)).reduce((a, p) => a + Number(p.amount), 0);
  return { held: sum(["HELD"]), direct: sum(["CONFIRMED"]) };
}

export async function advanceDeal(fd: FormData) {
  const { user, company, deal, side, back } = await dealFor(fd);
  const next = nextStatus(deal.status);
  if (!next || !canAdvance(deal.status, side)) redirect(back);
  if (next === "CLOSED") redirect(`${back}#accept`); // closing goes through acceptance
  if (next === "CONTRACT") {
    // Agreeing to the contract is the other side's answer to the last change of terms.
    if (deal.termsBy === company.id) fail(back, "otherSide");
    if (freightMissing(deal)) fail(back, "freight");
  }
  if (next === "PRODUCTION" && deal.paymentMethod === "SAFE_DEAL") {
    // Held by the escrow partner, or received by the seller directly while no partner is connected.
    const { held, direct } = await moneyOf(deal.id);
    if (held + direct + 0.005 < dealTotal(deal)) fail(back, "notPaid");
  }
  const rate = next === "CONTRACT" ? await commissionRate() : null;
  try {
    await db.$transaction(async (tx) => {
      const moved = await tx.deal.updateMany({
        where: { id: deal.id, status: deal.status, approval: null },
        data: { status: next, ...(rate != null ? { commissionRate: new Prisma.Decimal(rate) } : {}) },
      });
      if (moved.count !== 1) throw new Stop("changed");
      if (next === "CONTRACT") {
        const agreed = (side === "seller" && fd.get("overStock") === "1") || (await tx.dealEvent.count({ where: { dealId: deal.id, note: "productionAgreed|" } })) > 0;
        await reserveStock(tx, deal.id, agreed);
      }
      await tx.dealEvent.create({ data: { dealId: deal.id, userId: user.id, status: next } });
    });
  } catch (e) {
    if (e instanceof Stop) fail(back, e.reason);
    throw e;
  }
  await dealStatusEvent(deal, next);
  redirect(back);
}

/** The seller agrees in advance to make what the stock does not cover, so the buyer can agree to the contract. */
export async function agreeProduction(fd: FormData) {
  const { user, deal, side, back } = await dealFor(fd);
  if (side === "seller" && deal.status === "NEGOTIATION") {
    await db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: "productionAgreed|" } });
    await dealStatusEvent(deal, deal.status);
  }
  redirect(back);
}

/**
 * The buyer accepts the delivery, position by position. Accepted goods (with delivery and other
 * costs) go to the seller minus the operator's commission; the rest of the escrow returns to the buyer.
 */
export async function acceptDeal(fd: FormData) {
  const { user, deal, side, back } = await dealFor(fd);
  if (side !== "buyer" || deal.status !== "DELIVERED") redirect(back);
  const items = await db.dealItem.findMany({ where: { dealId: deal.id } });
  const qty = (i: { id: string; quantity: Prisma.Decimal }) => {
    const v = Number(String(fd.get(`acc_${i.id}`) ?? i.quantity).replace(",", "."));
    return Number.isFinite(v) ? Math.min(Math.max(v, 0), Number(i.quantity)) : Number(i.quantity);
  };
  const accepted = items.map((i) => ({ id: i.id, q: qty(i), price: Number(i.price), full: Number(i.quantity) }));
  const goodsAccepted = items.length ? accepted.reduce((a, i) => a + i.q * i.price, 0) : Number(deal.goodsTotal);
  const others = Number(deal.freight ?? 0) + Number(deal.duties ?? 0) + Number(deal.insurance ?? 0) + Number(deal.bankFees ?? 0) + Number(deal.otherCosts ?? 0);
  const acceptedTotal = r2(goodsAccepted + others);
  const rate = deal.commissionRate != null ? Number(deal.commissionRate) : await commissionRate();
  const commission = r2((goodsAccepted * rate) / 100);
  const { held } = await moneyOf(deal.id);
  const toSeller = Math.min(held, acceptedTotal);
  const refund = r2(held - toSeller);
  const short = accepted.filter((i) => i.q + 1e-9 < i.full);
  try {
    await db.$transaction(async (tx) => {
      const moved = await tx.deal.updateMany({
        where: { id: deal.id, status: "DELIVERED" },
        data: {
          status: "CLOSED",
          acceptedTotal: new Prisma.Decimal(acceptedTotal),
          commissionRate: new Prisma.Decimal(rate),
          commission: new Prisma.Decimal(commission),
          // Escrow pays the seller net of the commission; with direct payments the seller is invoiced for it.
          payout: held > 0 ? new Prisma.Decimal(r2(toSeller - Math.min(commission, toSeller))) : null,
          refunded: refund > 0 ? new Prisma.Decimal(refund) : null,
        },
      });
      if (moved.count !== 1) throw new Stop("changed");
      for (const a of accepted) await tx.dealItem.update({ where: { id: a.id }, data: { accepted: new Prisma.Decimal(a.q) } });
      await tx.payment.updateMany({ where: { dealId: deal.id, status: "HELD" }, data: { status: "RELEASED" } });
      if (refund > 0) {
        await tx.payment.create({ data: { dealId: deal.id, amount: new Prisma.Decimal(refund), currency: deal.currency, provider: "escrow", reference: "refund", status: "REFUNDED" } });
      }
      await tx.company.updateMany({ where: { id: { in: [deal.buyerId, deal.sellerId] } }, data: { dealsDone: { increment: 1 } } });
      await tx.dealEvent.create({
        data: { dealId: deal.id, userId: user.id, status: "CLOSED", note: `accepted|${acceptedTotal} ${deal.currency}${short.length ? ` (−${short.length})` : ""}` },
      });
    });
  } catch (e) {
    if (e instanceof Stop) fail(back, e.reason);
    throw e;
  }
  await touchCrmSafe(deal.buyerId, deal.sellerId, "deal", "CUSTOMER", `dealClosed|${deal.id}`, true);
  await touchCrmSafe(deal.sellerId, deal.buyerId, "deal", "CUSTOMER", `dealClosed|${deal.id}`, true);
  await dealStatusEvent(deal, "CLOSED");
  redirect(back);
}

export async function disputeDeal(fd: FormData) {
  const { user, company, deal, back } = await dealFor(fd);
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  if (canDispute(deal.status)) {
    const moved = await db.$transaction(async (tx) => {
      const m = await tx.deal.updateMany({ where: { id: deal.id, status: deal.status }, data: { status: "DISPUTE", disputeBy: company.id } });
      if (m.count === 1) await tx.dealEvent.create({ data: { dealId: deal.id, userId: user.id, status: "DISPUTE", note } });
      return m.count === 1;
    });
    if (moved) await dealStatusEvent(deal, "DISPUTE");
  }
  redirect(back);
}

/** Only the side that opened the dispute withdraws it (otherwise an admin decides). */
export async function resolveDispute(fd: FormData) {
  const { user, company, deal, back } = await dealFor(fd);
  if (deal.status !== "DISPUTE") redirect(back);
  if (deal.disputeBy && deal.disputeBy !== company.id) fail(back, "notYourDispute");
  const before = await db.dealEvent.findFirst({
    where: { dealId: deal.id, status: { notIn: ["DISPUTE"] } },
    orderBy: { createdAt: "desc" },
  });
  const status = before?.status ?? "PAYMENT";
  await db.$transaction([
    db.deal.updateMany({ where: { id: deal.id, status: "DISPUTE" }, data: { status, disputeBy: null } }),
    db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, status, note: "disputeResolved|" } }),
  ]);
  await dealStatusEvent(deal, status);
  redirect(back);
}

/**
 * Cancels a deal before production. Escrowed money returns to the buyer, reserved stock to the
 * seller, and a lot awarded to this deal can be awarded again. Money already paid directly to the
 * seller needs a dispute instead.
 */
export async function cancelDeal(fd: FormData) {
  const { user, deal, back } = await dealFor(fd, { waiting: true });
  if (!canCancel(deal.status)) redirect(back);
  if ((await moneyOf(deal.id)).direct > 0) fail(back, "paidUseDispute");
  try {
    await db.$transaction(async (tx) => {
      const moved = await tx.deal.updateMany({ where: { id: deal.id, status: deal.status }, data: { status: "CANCELLED", ...(deal.approval ? { approval: "REJECTED" } : {}) } });
      if (moved.count !== 1) throw new Stop("changed");
      const held = await tx.payment.updateMany({ where: { dealId: deal.id, status: "HELD" }, data: { status: "REFUNDED" } });
      await tx.payment.updateMany({ where: { dealId: deal.id, status: "PENDING" }, data: { status: "FAILED" } });
      await releaseStock(tx, deal.id);
      if (deal.rfqId) await reopenLot(tx, deal.rfqId, deal.bidId);
      await tx.dealEvent.create({ data: { dealId: deal.id, userId: user.id, status: "CANCELLED", note: held.count ? "refunded|" : null } });
    });
  } catch (e) {
    if (e instanceof Stop) fail(back, e.reason);
    throw e;
  }
  // An order the seller never saw is withdrawn quietly.
  if (!deal.approval) await dealStatusEvent(deal, "CANCELLED");
  redirect(back);
}

/** After a cancelled award the lot goes back to evaluation and the other offers can win. */
async function reopenLot(tx: Prisma.TransactionClient, rfqId: string, bidId: string | null) {
  const rfq = await tx.rfq.findUnique({ where: { id: rfqId } });
  if (!rfq) return;
  if (bidId) await tx.bid.update({ where: { id: bidId }, data: { status: "LOST" } });
  await tx.bid.updateMany({ where: { rfqId, status: "LOST", id: { not: bidId ?? "" } }, data: { status: "ACTIVE" } });
  await tx.rfq.update({ where: { id: rfqId }, data: { status: rfq.closesAt > new Date() ? "OPEN" : "CLOSED" } });
}

const money = z.union([z.literal("").transform(() => null), z.coerce.number().min(0).max(1e12)]);
function costsOf(fd: FormData, currency: string, rates: Rates) {
  const parsed = z.object({ freight: money, duties: money, insurance: money, bankFees: money, otherCosts: money }).safeParse({
    freight: String(fd.get("freight") ?? "").trim(),
    duties: String(fd.get("duties") ?? "").trim(),
    insurance: String(fd.get("insurance") ?? "").trim(),
    bankFees: String(fd.get("bankFees") ?? "").trim(),
    otherCosts: String(fd.get("otherCosts") ?? "").trim(),
  });
  if (!parsed.success) return null;
  const dec = (v: number | null) => (v == null ? null : new Prisma.Decimal(v));
  // Freight in another currency (a carrier's invoice in roubles for a deal in dollars): converted at today's
  // rate, and the original amount, rate and date are kept with the deal.
  const fcur = String(fd.get("freightCurrency") ?? currency);
  let freightFx: Prisma.InputJsonValue | typeof Prisma.DbNull = Prisma.DbNull;
  if (parsed.data.freight != null && fcur !== currency && rates[fcur] && rates[currency]) {
    const amount = parsed.data.freight;
    parsed.data.freight = Math.round(convert(amount, fcur, currency, rates) * 100) / 100;
    freightFx = { amount, currency: fcur, rate: Math.round((rates[fcur] / rates[currency]) * 1e6) / 1e6, at: new Date().toISOString() };
  }
  return { freightFx, freight: dec(parsed.data.freight), duties: dec(parsed.data.duties), insurance: dec(parsed.data.insurance), bankFees: dec(parsed.data.bankFees), otherCosts: dec(parsed.data.otherCosts) };
}
/** Claims period and dispute forum, set with the costs before the contract. */
function disputeTermsOf(fd: FormData) {
  const days = Number(fd.get("claimDays"));
  const forum = String(fd.get("arbitration") ?? "");
  return {
    ...(Number.isInteger(days) && days >= 1 && days <= 365 ? { claimDays: days } : {}),
    ...((ARBITRATION as readonly string[]).includes(forum) ? { arbitration: forum } : {}),
  };
}
const costsNote = (c: NonNullable<ReturnType<typeof costsOf>>, cur: string) => {
  const fx = c.freightFx !== Prisma.DbNull ? (c.freightFx as { amount: number; currency: string; rate: number }) : null;
  return [c.freight, c.duties, c.insurance, c.bankFees, c.otherCosts].map((v) => (v == null ? "—" : String(v))).join(" / ") + ` ${cur}` + (fx ? ` (${fx.amount} ${fx.currency} @ ${fx.rate})` : "");
};

/** Before the contract: either side sets delivery, duties, insurance and bank costs; the other side then agrees. */
export async function updateCosts(fd: FormData) {
  const { user, company, deal, back } = await dealFor(fd);
  const c = costsOf(fd, deal.currency, await getRates());
  if (!costsEditable(deal.status) || !c) redirect(back);
  await db.$transaction([
    db.deal.updateMany({ where: { id: deal.id, status: "NEGOTIATION" }, data: { ...c, ...disputeTermsOf(fd), termsBy: company.id } }),
    db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `costs|${costsNote(c, deal.currency)}` } }),
  ]);
  await dealStatusEvent(deal, deal.status);
  redirect(back);
}

/** After the contract: a change of costs is a proposal until the other side accepts it. */
export async function proposeCosts(fd: FormData) {
  const { user, company, deal, back } = await dealFor(fd);
  const c = costsOf(fd, deal.currency, await getRates());
  if (!costsProposable(deal.status) || !c) redirect(back);
  await db.$transaction([
    db.dealChange.updateMany({ where: { dealId: deal.id, status: "PENDING" }, data: { status: "WITHDRAWN", decidedAt: new Date() } }),
    db.dealChange.create({ data: { dealId: deal.id, companyId: company.id, ...c } }),
    db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `costsProposed|${costsNote(c, deal.currency)}` } }),
  ]);
  await dealStatusEvent(deal, deal.status);
  redirect(back);
}

export async function decideChange(fd: FormData) {
  const { user, company, deal, back } = await dealFor(fd);
  const ch = await db.dealChange.findFirst({ where: { id: String(fd.get("changeId")), dealId: deal.id, status: "PENDING" } });
  if (!ch) redirect(back);
  const own = ch.companyId === company.id;
  const decision = String(fd.get("decision"));
  if (own && decision !== "withdraw") redirect(back);
  if (!own && !["accept", "reject"].includes(decision)) redirect(back);
  const status = decision === "accept" ? "ACCEPTED" : decision === "reject" ? "REJECTED" : "WITHDRAWN";
  await db.$transaction(async (tx) => {
    const set = await tx.dealChange.updateMany({ where: { id: ch.id, status: "PENDING" }, data: { status, decidedAt: new Date() } });
    if (set.count !== 1) return;
    if (status === "ACCEPTED") {
      await tx.deal.update({ where: { id: deal.id }, data: { freight: ch.freight, duties: ch.duties, insurance: ch.insurance, bankFees: ch.bankFees, otherCosts: ch.otherCosts, freightFx: ch.freightFx ?? Prisma.DbNull } });
    }
    await tx.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `change${status}|` } });
  });
  await dealStatusEvent(deal, deal.status);
  redirect(back);
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function postMessage(fd: FormData) {
  const { user, company, deal, lang } = await dealFor(fd);
  const body = String(fd.get("body") ?? "").trim().slice(0, 4000);
  if (body) await db.dealMessage.create({ data: { dealId: deal.id, userId: user.id, companyId: company.id, body } });
  revalidatePath(`/${lang}/deals/${deal.id}`);
}

export async function addDocument(fd: FormData) {
  const { company, deal, back } = await dealFor(fd);
  const parsed = z
    .object({ kind: z.enum(DocKind), title: z.string().trim().min(2).max(200), url: z.url().refine((u) => u.startsWith("https://") || u.startsWith("http://")) })
    .safeParse({ kind: fd.get("kind"), title: fd.get("title"), url: fd.get("url") });
  if (parsed.success) await db.dealDocument.create({ data: { ...parsed.data, dealId: deal.id, companyId: company.id } });
  redirect(back);
}

/**
 * Simple electronic signature of the contract: the signer's account confirms the hash of the current terms
 * (parties, items, prices, costs, Incoterms, payment, claims and forum). A later change of terms makes the
 * signature stale, and both sides sign again.
 */
export async function signContract(fd: FormData) {
  const { user, deal, side, back } = await dealFor(fd);
  if (!side || ["CANCELLED", "CLOSED"].includes(deal.status)) redirect(back);
  const full = await db.deal.findUnique({ where: { id: deal.id }, include: { items: true } });
  if (!full) redirect(back);
  await db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `signed|${side}|${contractHash(full)}` } });
  redirect(`${back}?signed=1#documents`);
}

/** Long-term contract: the seller marks a delivery shipped; the buyer accepts it with the quantity received. */
export async function shipDelivery(fd: FormData) {
  const { user, deal, side, back } = await dealFor(fd);
  if (side !== "seller" || ["CANCELLED", "CLOSED", "NEGOTIATION"].includes(deal.status)) redirect(back);
  const s = await db.dealShipment.findFirst({ where: { id: String(fd.get("shipmentId")), dealId: deal.id } });
  if (!s) redirect(back);
  const set = await db.dealShipment.updateMany({ where: { id: s.id, status: "PLANNED" }, data: { status: "SHIPPED", shippedAt: new Date() } });
  if (set.count === 1) await db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `shipped|#${s.seq} ${s.quantity}` } });
  redirect(`${back}?s=${s.seq}#shipments`);
}

export async function acceptDelivery(fd: FormData) {
  const { user, deal, side, back } = await dealFor(fd);
  if (side !== "buyer") redirect(back);
  const s = await db.dealShipment.findFirst({ where: { id: String(fd.get("shipmentId")), dealId: deal.id } });
  if (!s) redirect(back);
  const v = Number(String(fd.get("accepted") ?? s.quantity).replace(",", "."));
  const q = Number.isFinite(v) ? Math.min(Math.max(v, 0), Number(s.quantity)) : Number(s.quantity);
  const set = await db.dealShipment.updateMany({ where: { id: s.id, status: "SHIPPED" }, data: { status: "ACCEPTED", accepted: new Prisma.Decimal(q), acceptedAt: new Date() } });
  if (set.count === 1) await db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `deliveryAccepted|#${s.seq} ${q} / ${s.quantity}` } });
  redirect(`${back}?a=${s.seq}#shipments`);
}
