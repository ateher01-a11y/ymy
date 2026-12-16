"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";

async function dealFor(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) } });
  if (!deal || !company || (deal.buyerId !== company.id && deal.sellerId !== company.id)) redirect(`/${lang}/account/deals`);
  return { user, deal, isBuyer: deal.buyerId === company.id, back: `/${lang}/deals/${deal.id}` };
}

/** The buyer records a payment made outside the platform (bank transfer, L/C). */
export async function recordPayment(fd: FormData) {
  const { user, deal, isBuyer, back } = await dealFor(fd);
  const amount = z.coerce.number().positive().max(1e12).safeParse(fd.get("amount"));
  const reference = String(fd.get("reference") ?? "").trim().slice(0, 200) || null;
  if (isBuyer && amount.success && !["CLOSED", "CANCELLED"].includes(deal.status)) {
    await db.$transaction([
      db.payment.create({ data: { dealId: deal.id, amount: new Prisma.Decimal(amount.data), currency: deal.currency, provider: "manual", reference } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `paymentSent|${amount.data} ${deal.currency}` } }),
    ]);
  }
  redirect(back);
}

/** The seller confirms the money arrived. */
export async function confirmPayment(fd: FormData) {
  const { user, deal, isBuyer, back } = await dealFor(fd);
  const payment = await db.payment.findFirst({ where: { id: String(fd.get("paymentId")), dealId: deal.id, status: "PENDING" } });
  if (!isBuyer && payment && payment.provider === "manual") {
    await db.$transaction([
      db.payment.update({ where: { id: payment.id }, data: { status: "CONFIRMED" } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `paymentReceived|${payment.amount} ${payment.currency}` } }),
    ]);
  }
  redirect(back);
}
