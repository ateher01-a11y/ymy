"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DocKind, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { touchCrmSafe } from "@/lib/crm";
import { canAdvance, canCancel, canDispute, costsEditable, nextStatus, type Side } from "@/lib/deal";
import { dealStatusEvent } from "@/lib/webhooks";

/** Loads the deal for the signed-in user and tells which side of it they are on. */
async function dealFor(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) } });
  if (!deal || !company || (deal.buyerId !== company.id && deal.sellerId !== company.id)) redirect(`/${lang}/account/deals`);
  const side: Side = deal.buyerId === company.id ? "buyer" : "seller";
  const back = `/${lang}/deals/${deal.id}`;
  return { lang, user, company, deal, side, back };
}

export async function advanceDeal(fd: FormData) {
  const { user, deal, side, back } = await dealFor(fd);
  const next = nextStatus(deal.status);
  if (next && canAdvance(deal.status, side)) {
    await db.$transaction(async (tx) => {
      await tx.deal.update({ where: { id: deal.id }, data: { status: next } });
      await tx.dealEvent.create({ data: { dealId: deal.id, userId: user.id, status: next } });
      if (next === "CLOSED") {
        // The buyer accepted the goods: escrowed money goes to the seller.
        await tx.payment.updateMany({ where: { dealId: deal.id, status: "HELD" }, data: { status: "RELEASED" } });
        await tx.company.updateMany({ where: { id: { in: [deal.buyerId, deal.sellerId] } }, data: { dealsDone: { increment: 1 } } });
      }
    });
    if (next === "CLOSED") {
      await touchCrmSafe(deal.buyerId, deal.sellerId, "deal", "CUSTOMER", `dealClosed|${deal.id}`, true);
      await touchCrmSafe(deal.sellerId, deal.buyerId, "deal", "CUSTOMER", `dealClosed|${deal.id}`, true);
    }
    await dealStatusEvent(deal, next);
  }
  redirect(back);
}

export async function disputeDeal(fd: FormData) {
  const { user, deal, back } = await dealFor(fd);
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  if (canDispute(deal.status)) {
    await db.$transaction([
      db.deal.update({ where: { id: deal.id }, data: { status: "DISPUTE" } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, status: "DISPUTE", note } }),
    ]);
    await dealStatusEvent(deal, "DISPUTE");
  }
  redirect(back);
}

/** Either side withdraws its dispute: the deal returns to the stage it was in. */
export async function resolveDispute(fd: FormData) {
  const { user, deal, back } = await dealFor(fd);
  if (deal.status === "DISPUTE") {
    const before = await db.dealEvent.findFirst({
      where: { dealId: deal.id, status: { notIn: ["DISPUTE"] } },
      orderBy: { createdAt: "desc" },
    });
    const status = before?.status ?? "PAYMENT";
    await db.$transaction([
      db.deal.update({ where: { id: deal.id }, data: { status } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, status, note: "disputeResolved|" } }),
    ]);
    await dealStatusEvent(deal, status);
  }
  redirect(back);
}

export async function cancelDeal(fd: FormData) {
  const { user, deal, back } = await dealFor(fd);
  if (canCancel(deal.status)) {
    await db.$transaction([
      db.deal.update({ where: { id: deal.id }, data: { status: "CANCELLED" } }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, status: "CANCELLED" } }),
    ]);
    await dealStatusEvent(deal, "CANCELLED");
  }
  redirect(back);
}

export async function updateCosts(fd: FormData) {
  const { user, deal, back } = await dealFor(fd);
  const money = z.coerce.number().min(0).max(1e12);
  const freight = money.safeParse(fd.get("freight") || 0);
  const duties = money.safeParse(fd.get("duties") || 0);
  if (costsEditable(deal.status) && freight.success && duties.success) {
    await db.$transaction([
      db.deal.update({
        where: { id: deal.id },
        data: { freight: new Prisma.Decimal(freight.data), duties: new Prisma.Decimal(duties.data) },
      }),
      db.dealEvent.create({ data: { dealId: deal.id, userId: user.id, note: `costs|${freight.data} / ${duties.data} ${deal.currency}` } }),
    ]);
  }
  redirect(back);
}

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
