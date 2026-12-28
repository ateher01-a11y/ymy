"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { emit } from "@/lib/webhooks";

import { FINANCE_KINDS } from "@/lib/finance";
const STATUSES = ["NEW", "IN_REVIEW", "APPROVED", "DECLINED"] as const;

const input = z.object({
  kind: z.enum(FINANCE_KINDS),
  amount: z.coerce.number().positive().max(1e12),
  currency: z.string().regex(/^[A-Z]{3,4}$/),
  termDays: z.coerce.number().int().min(0).max(720).optional(),
  dealId: z.string().max(40).optional(),
  note: z.string().max(2000).optional(),
});

/** Application for deferred payment, factoring, a letter of credit, a guarantee or freight financing. */
export async function applyFinance(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  if (!user || !company) redirect(`/${lang}/login?next=/${lang}/finance`);
  const v = input.safeParse({
    kind: fd.get("kind"), amount: fd.get("amount"), currency: fd.get("currency"),
    termDays: fd.get("termDays") || undefined, dealId: fd.get("dealId") || undefined, note: fd.get("note") || undefined,
  });
  if (!v.success) redirect(`/${lang}/finance?err=1#apply`);
  let dealId: string | null = null;
  if (v.data.dealId) {
    const d = await db.deal.findUnique({ where: { id: v.data.dealId } });
    if (d && (d.buyerId === company.id || d.sellerId === company.id)) dealId = d.id;
  }
  await db.financeRequest.create({ data: { companyId: company.id, userId: user.id, kind: v.data.kind, amount: v.data.amount, currency: v.data.currency, termDays: v.data.termDays ?? null, dealId, note: v.data.note ?? null } });
  revalidatePath(`/${lang}/finance`);
  redirect(`/${lang}/finance?sent=1#mine`);
}

/** Platform staff move an application along (until partner banks answer through their API). */
export async function decideFinance(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const user = await getCurrentUser();
  if (!user?.isAdmin) redirect(`/${lang}`);
  const status = String(fd.get("status") ?? "");
  if (!(STATUSES as readonly string[]).includes(status)) return;
  const r = await db.financeRequest.update({ where: { id: String(fd.get("id") ?? "") }, data: { status, decision: String(fd.get("decision") ?? "").slice(0, 500) || null } });
  await emit([r.companyId], "finance.updated", { status, link: "/finance#mine" });
  revalidatePath(`/${lang}/admin/finance-requests`);
}
