"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { availableProviders, providers } from "@/lib/payments/providers";
import { paymentEvent } from "@/lib/webhooks";
import { dealTotal } from "@/lib/deal";

async function dealFor(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) }, include: { buyer: true, seller: true } });
  if (!deal || !company || (deal.buyerId !== company.id && deal.sellerId !== company.id)) redirect(`/${lang}/account/deals`);
  return { user, deal, isBuyer: deal.buyerId === company.id, back: `/${lang}/deals/${deal.id}` };
}

/** The buyer pays through one of the enabled rails: manual transfer, escrow, crypto, bank API. */
export async function startPayment(fd: FormData) {
  const { user, deal, isBuyer, back } = await dealFor(fd);
  const amount = z.coerce.number().positive().max(1e12).safeParse(fd.get("amount"));
  const providerId = String(fd.get("provider") ?? "manual");
  const provider = availableProviders(deal.currency).find((p) => p.id === providerId);
  const reference = String(fd.get("reference") ?? "").trim().slice(0, 200) || null;
  if (!isBuyer || !amount.success || !provider || ["CLOSED", "CANCELLED"].includes(deal.status)) redirect(back);
  // No paying more than what is still due (pending payments count as on their way). The deal row
  // is locked, so two payments sent at once cannot both pass the check.
  const payment = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Deal" WHERE id = ${deal.id} FOR UPDATE`;
    const counted = await tx.payment.aggregate({ where: { dealId: deal.id, status: { in: ["PENDING", "HELD", "CONFIRMED", "RELEASED"] } }, _sum: { amount: true } });
    if (amount.data > dealTotal(deal) - Number(counted._sum.amount ?? 0) + 0.01) return null;
    return tx.payment.create({
      data: { dealId: deal.id, amount: new Prisma.Decimal(amount.data), currency: deal.currency, provider: provider.id, reference },
    });
  });
  if (!payment) redirect(`${back}?err=overpay`);
  const result = await provider.create({
    paymentId: payment.id,
    dealId: deal.id,
    amount: amount.data,
    currency: deal.currency,
    payerCompany: deal.buyer.name,
    payeeCompany: deal.seller.name,
  });
  await db.$transaction([
    db.payment.update({ where: { id: payment.id }, data: { providerRef: result.providerRef, status: result.status, instructions: result.instructions } }),
    db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `paymentSent|${amount.data} ${deal.currency} · ${provider.id}` } }),
  ]);
  await paymentEvent(payment.id);
  redirect(back);
}

/** The seller confirms a manual transfer arrived. */
export async function confirmPayment(fd: FormData) {
  const { user, deal, isBuyer, back } = await dealFor(fd);
  const payment = await db.payment.findFirst({ where: { id: String(fd.get("paymentId")), dealId: deal.id, status: "PENDING", provider: "manual" } });
  if (!isBuyer && payment) {
    await db.$transaction([
      db.payment.update({ where: { id: payment.id }, data: { status: "CONFIRMED" } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `paymentReceived|${payment.amount} ${payment.currency}` } }),
    ]);
    await paymentEvent(payment.id);
  }
  redirect(back);
}

/** Sandbox only: plays the provider's part so the flow can be shown without real money. */
export async function simulateProvider(fd: FormData) {
  const { user, deal, isBuyer, back } = await dealFor(fd);
  const payment = await db.payment.findFirst({ where: { id: String(fd.get("paymentId")), dealId: deal.id, status: "PENDING" } });
  const provider = payment ? providers[payment.provider] : undefined;
  if (isBuyer && payment && provider?.sandbox() && provider.enabled()) {
    const status = provider.kind === "escrow" ? "HELD" : "CONFIRMED";
    await db.$transaction([
      db.payment.update({ where: { id: payment.id }, data: { status } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `provider|${provider.id} (sandbox): ${status}` } }),
    ]);
    await paymentEvent(payment.id);
  }
  redirect(back);
}
