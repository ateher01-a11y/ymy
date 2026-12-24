"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { railsFor } from "@/lib/payments/providers";
import type { CryptoQuote } from "@/lib/payments/types";
import { paymentEvent } from "@/lib/webhooks";
import { dealTotal } from "@/lib/deal";
import { convert } from "@/lib/money";
import { PAY_ASSETS, QUOTE_MAX_RATE_AGE_MS, QUOTE_MINUTES, coinAmount } from "@/lib/crypto-assets";
import { refreshCryptoIfStale } from "@/lib/crypto-rates";

async function dealFor(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) }, include: { buyer: true, seller: true } });
  if (!deal || !company || (deal.buyerId !== company.id && deal.sellerId !== company.id)) redirect(`/${lang}/account/deals`);
  if (deal.approval) redirect(`/${lang}/deals/${deal.id}?err=approval`);
  return { user, deal, isBuyer: deal.buyerId === company.id, back: `/${lang}/deals/${deal.id}` };
}

/** The buyer pays through one of the enabled rails: manual transfer, escrow, crypto, bank API. */
export async function startPayment(fd: FormData) {
  const { user, deal, isBuyer, back } = await dealFor(fd);
  const amount = z.coerce.number().positive().max(1e12).safeParse(fd.get("amount"));
  const providerId = String(fd.get("provider") ?? "manual");
  const provider = railsFor(deal).find((r) => r.id === providerId)?.provider;
  const reference = String(fd.get("reference") ?? "").trim().slice(0, 200) || null;
  if (!isBuyer || !amount.success || !provider || ["CLOSED", "CANCELLED"].includes(deal.status)) redirect(back);
  const crypto = provider.kind === "crypto" ? await cryptoQuote(String(fd.get("asset") ?? PAY_ASSETS[0].id), amount.data, deal.currency) : undefined;
  if (crypto === null) redirect(`${back}?err=noRate`);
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
    crypto,
  });
  await db.$transaction([
    db.payment.update({ where: { id: payment.id }, data: { providerRef: result.providerRef, status: result.status, instructions: result.instructions } }),
    db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `paymentSent|${amount.data} ${deal.currency} · ${provider.id}${crypto ? ` · ${crypto.amount} ${crypto.coin} (${crypto.network})` : ""}` } }),
  ]);
  await paymentEvent(payment.id);
  redirect(back);
}

/**
 * Amount in the chosen coin at the exchange rate, fixed for 30 minutes. Coin rates are refreshed first when
 * older than 15 minutes; null when there is no rate, or only one older than an hour (stablecoins excepted).
 */
async function cryptoQuote(assetId: string, amount: number, currency: string): Promise<CryptoQuote | null> {
  const asset = PAY_ASSETS.find((a) => a.id === assetId);
  if (!asset) return null;
  await refreshCryptoIfStale(db).catch(() => null);
  const rows = await db.currencyRate.findMany({ where: { quote: { in: [asset.coin, currency, "USD"] } } });
  const coin = rows.find((r) => r.quote === asset.coin);
  const rates = Object.fromEntries(rows.map((r) => [r.quote, Number(r.perUsd)]));
  const stable = asset.coin === "USDT" || asset.coin === "USDC";
  if (!coin || !rates[currency] || (!stable && Date.now() - coin.updatedAt.getTime() > QUOTE_MAX_RATE_AGE_MS)) return null;
  return {
    asset: asset.id,
    coin: asset.coin,
    network: asset.network,
    amount: coinAmount(convert(amount, currency, asset.coin, rates), asset.coin),
    rate: convert(1, asset.coin, currency, rates),
    source: coin.source ?? "",
    validUntil: new Date(Date.now() + QUOTE_MINUTES * 60_000),
  };
}

/** The buyer drops a crypto invoice whose rate has expired, to ask for a new one. */
export async function cancelPayment(fd: FormData) {
  const { user, deal, isBuyer, back } = await dealFor(fd);
  const payment = await db.payment.findFirst({ where: { id: String(fd.get("paymentId")), dealId: deal.id, status: "PENDING", provider: "crypto" } });
  const until = (payment?.instructions as Record<string, string> | null)?.validUntil;
  if (isBuyer && payment && until && new Date(until).getTime() < Date.now()) {
    await db.$transaction([
      db.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `paymentCancelled|${payment.amount} ${payment.currency} · crypto` } }),
    ]);
    await paymentEvent(payment.id);
  }
  redirect(back);
}

/** The seller confirms a manual transfer arrived. */
export async function confirmPayment(fd: FormData) {
  const { user, deal, isBuyer, back } = await dealFor(fd);
  const payment = await db.payment.findFirst({ where: { id: String(fd.get("paymentId")), dealId: deal.id, status: "PENDING", provider: "manual" } });
  if (!isBuyer && payment) {
    // Conditional, so a second click or a cancelled payment changes nothing.
    const set = await db.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "CONFIRMED" } });
    if (set.count !== 1) redirect(back);
    await db.$transaction([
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
  const rail = payment ? railsFor(deal).find((r) => r.id === payment.provider) : undefined;
  if (isBuyer && payment && rail?.sandbox) {
    const provider = rail.provider;
    const status = provider.kind === "escrow" ? "HELD" : "CONFIRMED";
    await db.$transaction([
      db.payment.update({ where: { id: payment.id }, data: { status } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `provider|${provider.id} (sandbox): ${status}` } }),
    ]);
    await paymentEvent(payment.id);
  }
  redirect(back);
}
