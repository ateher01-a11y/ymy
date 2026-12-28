"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { touchCrmSafe } from "@/lib/crm";
import { releaseStock } from "@/lib/deal-stock";
import { emit } from "@/lib/webhooks";

const num = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").replace(",", ".").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

async function manager(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships[0];
  if (!m || !["owner", "admin"].includes(m.role)) redirect(`/${lang}/account`);
  return { lang, user, company: m.company };
}

/** Company buying rules: approval limit, monthly budget and its currency. Owners and admins only. */
export async function saveBuyingRules(fd: FormData) {
  const { lang, company } = await manager(fd);
  const cur = String(fd.get("budgetCurrency") ?? "").toUpperCase().slice(0, 10) || null;
  await db.company.update({ where: { id: company.id }, data: { approvalLimit: num(fd.get("approvalLimit")), budgetMonthly: num(fd.get("budgetMonthly")), budgetCurrency: cur } });
  revalidatePath(`/${lang}/account/team`);
  redirect(`/${lang}/account/team?saved=1#rules`);
}

/** A person's own per-order limit; empty = the company's approval limit applies. */
export async function saveMemberLimit(fd: FormData) {
  const { lang, company } = await manager(fd);
  const id = String(fd.get("membershipId") ?? "");
  await db.membership.updateMany({ where: { id, companyId: company.id }, data: { spendLimit: num(fd.get("spendLimit")) } });
  revalidatePath(`/${lang}/account/team`);
  redirect(`/${lang}/account/team?saved=1#rules`);
}

/** The manager approves (the seller now sees the order) or rejects (the deal is cancelled) a member's order. */
export async function decideApproval(fd: FormData) {
  const { lang, user, company } = await manager(fd);
  const deal = await db.deal.findFirst({ where: { id: String(fd.get("dealId") ?? ""), buyerId: company.id, approval: "PENDING" } });
  if (!deal) redirect(`/${lang}/account/spend#approvals`);
  const ok = fd.get("decision") === "approve";
  // Two managers deciding at once: the first decision stands.
  const mine = await db.$transaction(async (tx) => {
    const moved = await tx.deal.updateMany({
      where: { id: deal.id, approval: "PENDING", ...(ok ? { status: "NEGOTIATION" as const } : {}) },
      data: ok ? { approval: null, approvalBy: user.id } : { approval: "REJECTED", approvalBy: user.id, status: "CANCELLED" },
    });
    if (moved.count !== 1) return false;
    if (!ok) await releaseStock(tx, deal.id);
    await tx.dealEvent.create({ data: { dealId: deal.id, userId: user.id, ...(ok ? { note: "approved|" } : { status: "CANCELLED" as const, note: "approvalRejected|" }) } });
    return true;
  });
  if (!mine) redirect(`/${lang}/account/spend#approvals`);
  if (ok) {
    await touchCrmSafe(company.id, deal.sellerId, "deal", "NEGOTIATION", `ordered|${deal.id.slice(-6)}`);
    await touchCrmSafe(deal.sellerId, company.id, "deal", "NEGOTIATION", `order|${deal.id.slice(-6)}`);
    await emit([deal.sellerId], "deal.status_changed", { dealId: deal.id, status: deal.status });
  }
  await emit([company.id], "approval.decided", { dealId: deal.id, status: ok ? "APPROVED" : "REJECTED" });
  revalidatePath(`/${lang}/account/spend`);
  redirect(`/${lang}/account/spend#approvals`);
}
