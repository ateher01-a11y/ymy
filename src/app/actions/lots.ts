"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ensureOwnerKey } from "@/lib/cart";
import { hasLocale, type Locale } from "@/lib/i18n";
import { touchCrmSafe } from "@/lib/crm";

const langOf = (fd: FormData): Locale => (hasLocale(String(fd.get("lang"))) ? (String(fd.get("lang")) as Locale) : "en");
/** Only same-site paths are followed back. */
const backOf = (fd: FormData, lang: string) => {
  const b = String(fd.get("back") ?? "");
  return /^\/[a-z]{2}\/rfq(\/|\?|$)/.test(b) ? b : `/${lang}/rfq`;
};

/** Star / unstar a lot (guests too, like product favorites). */
export async function toggleLotFavorite(fd: FormData) {
  const lang = langOf(fd);
  const rfqId = String(fd.get("rfqId"));
  const key = await ensureOwnerKey();
  const id = { ownerKey_rfqId: { ownerKey: key, rfqId } };
  if (await db.rfqFavorite.findUnique({ where: id })) await db.rfqFavorite.delete({ where: id });
  else if (await db.rfq.count({ where: { id: rfqId } })) await db.rfqFavorite.create({ data: { ownerKey: key, rfqId } });
  revalidatePath(`/${lang}/rfq`);
  redirect(backOf(fd, lang));
}

/** A supplier asks the customer a public question about the lot. */
export async function askLotQuestion(fd: FormData) {
  const lang = langOf(fd);
  const rfqId = String(fd.get("rfqId"));
  const back = `/${lang}/rfq/${rfqId}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login?next=${encodeURIComponent(back)}`);
  const company = user.memberships[0]?.company;
  if (!company) redirect(`/${lang}/register`);
  const text = z.string().trim().min(3).max(2000).safeParse(fd.get("text"));
  const rfq = await db.rfq.findUnique({ where: { id: rfqId } });
  if (!rfq || !text.success || rfq.buyerId === company.id) redirect(`${back}?q=invalid#questions`);
  await db.rfqQuestion.create({ data: { rfqId, companyId: company.id, userId: user.id, text: text.data } });
  await touchCrmSafe(rfq.buyerId, company.id, "bid", "LEAD", `lotQuestion|${rfq.title}`);
  redirect(`${back}?q=sent#questions`);
}

/** The customer answers a question; the answer is public. */
export async function answerLotQuestion(fd: FormData) {
  const lang = langOf(fd);
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const q = await db.rfqQuestion.findUnique({ where: { id: String(fd.get("questionId")) }, include: { rfq: true } });
  const answer = z.string().trim().min(1).max(4000).safeParse(fd.get("answer"));
  if (!q || !company || q.rfq.buyerId !== company.id || !answer.success) redirect(`/${lang}/rfq`);
  await db.rfqQuestion.update({ where: { id: q.id }, data: { answer: answer.data, answeredAt: new Date() } });
  redirect(`/${lang}/rfq/${q.rfqId}?q=answered#questions`);
}
