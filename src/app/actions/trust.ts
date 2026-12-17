"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { DealStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin";
import { hasLocale } from "@/lib/i18n";
import { dealStatusEvent } from "@/lib/webhooks";

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");

async function companyOf(lang: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships[0];
  if (!m) redirect(`/${lang}/register`);
  return { user, company: m.company, role: m.role };
}

/** Average of visible review scores; null until the first review. */
async function recomputeRating(companyId: string) {
  const agg = await db.review.aggregate({ where: { targetCompanyId: companyId, hidden: false }, _avg: { score: true } });
  const avg = agg._avg.score;
  await db.company.update({ where: { id: companyId }, data: { rating: avg == null ? null : new Prisma.Decimal(avg.toFixed(2)) } });
}

// ---- Company side -------------------------------------------------------

export async function requestVerification(fd: FormData) {
  const lang = langOf(fd);
  const { company, role } = await companyOf(lang);
  const titles = fd.getAll("docTitle").map(String);
  const urls = fd.getAll("docUrl").map(String);
  const docs = urls
    .map((url, i) => ({ title: (titles[i] ?? "").trim().slice(0, 200), url: url.trim() }))
    .filter((d) => d.url && z.url().safeParse(d.url).success);
  const note = String(fd.get("note") ?? "").trim().slice(0, 2000) || null;
  const pending = await db.verificationRequest.findFirst({ where: { companyId: company.id, status: "PENDING" } });
  if (["owner", "admin"].includes(role) && !company.verified && !pending && docs.length > 0) {
    await db.verificationRequest.create({ data: { companyId: company.id, documents: docs, note } });
  }
  redirect(`/${lang}/account/verification`);
}

export async function leaveReview(fd: FormData) {
  const lang = langOf(fd);
  const { company } = await companyOf(lang);
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) } });
  const score = z.coerce.number().int().min(1).max(5).safeParse(fd.get("score"));
  if (deal && deal.status === "CLOSED" && score.success && (deal.buyerId === company.id || deal.sellerId === company.id)) {
    const target = deal.buyerId === company.id ? deal.sellerId : deal.buyerId;
    const comment = String(fd.get("comment") ?? "").trim().slice(0, 2000) || null;
    await db.review.upsert({
      where: { dealId_authorCompanyId: { dealId: deal.id, authorCompanyId: company.id } },
      create: { dealId: deal.id, authorCompanyId: company.id, targetCompanyId: target, score: score.data, comment },
      update: {},
    });
    await recomputeRating(target);
  }
  redirect(`/${lang}/deals/${deal?.id ?? ""}`);
}

// ---- Platform staff -----------------------------------------------------

export async function decideVerification(fd: FormData) {
  const lang = langOf(fd);
  const admin = await requireAdmin(lang);
  const req = await db.verificationRequest.findUnique({ where: { id: String(fd.get("requestId")) } });
  if (req && req.status === "PENDING") {
    const approve = fd.get("decision") === "approve";
    await db.$transaction([
      db.verificationRequest.update({
        where: { id: req.id },
        data: { status: approve ? "APPROVED" : "REJECTED", reviewerId: admin.id, reviewNote: String(fd.get("reviewNote") ?? "").trim() || null, decidedAt: new Date() },
      }),
      ...(approve ? [db.company.update({ where: { id: req.companyId }, data: { verified: true } })] : []),
    ]);
  }
  redirect(`/${lang}/admin?tab=verifications`);
}

export async function setCompanyFlag(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const id = String(fd.get("companyId"));
  const flag = String(fd.get("flag"));
  const value = fd.get("value") === "1";
  if (flag === "verified" || flag === "blocked") await db.company.update({ where: { id }, data: { [flag]: value } });
  redirect(`/${lang}/admin?tab=companies`);
}

export async function moderateProduct(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  await db.product.update({ where: { id: String(fd.get("productId")) }, data: { published: fd.get("publish") === "1" } });
  redirect(`/${lang}/admin?tab=products`);
}

export async function hideReview(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const review = await db.review.update({ where: { id: String(fd.get("reviewId")) }, data: { hidden: fd.get("hidden") === "1" } });
  await recomputeRating(review.targetCompanyId);
  redirect(`/${lang}/admin?tab=reviews`);
}

/** Staff decide a dispute: the deal continues at a chosen stage, or is cancelled. */
export async function decideDispute(fd: FormData) {
  const lang = langOf(fd);
  const admin = await requireAdmin(lang);
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) } });
  const status = z.enum(DealStatus).safeParse(fd.get("status"));
  // Closing goes through the buyer's acceptance (commission, refunds), so the operator returns the deal to "delivered".
  if (deal && deal.status === "DISPUTE" && status.success && !["DISPUTE", "CLOSED"].includes(status.data)) {
    const note = `adminDecision|${String(fd.get("note") ?? "").trim().slice(0, 1000)}`;
    await db.$transaction([
      db.deal.update({ where: { id: deal.id }, data: { status: status.data, disputeBy: null } }),
      // A cancelled deal gives reserved stock back.
      ...(status.data === "CANCELLED"
        ? [
            db.$executeRaw`UPDATE "Product" p SET stock = COALESCE(p.stock, 0) + i."fromStock" FROM "DealItem" i WHERE i."dealId" = ${deal.id} AND i."productId" = p.id AND i."fromStock" > 0`,
            db.dealItem.updateMany({ where: { dealId: deal.id }, data: { fromStock: 0 } }),
          ]
        : []),
      db.dealEvent.create({ data: { dealId: deal.id, userId: admin.id, status: status.data, note } }),
      // A cancelled deal returns escrowed money to the buyer.
      ...(status.data === "CANCELLED" ? [db.payment.updateMany({ where: { dealId: deal.id, status: "HELD" }, data: { status: "REFUNDED" } })] : []),
    ]);
    await dealStatusEvent(deal, status.data);
  }
  redirect(`/${lang}/admin?tab=disputes`);
}
