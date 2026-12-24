"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale, t, type Locale } from "@/lib/i18n";
import { touchCrmSafe } from "@/lib/crm";

async function context(fd: FormData) {
  const raw = String(fd.get("lang"));
  const lang: Locale = hasLocale(raw) ? raw : "en";
  const product = await db.product.findUnique({ where: { id: String(fd.get("productId")) } });
  if (!product) redirect(`/${lang}/catalog`);
  const back = `/${lang}/products/${product.slug}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login?next=${encodeURIComponent(back)}`);
  const company = user.memberships[0]?.company;
  if (!company) redirect(`/${lang}/register`);
  return { lang, product, back, user, company };
}

const reviewSchema = z.object({ score: z.coerce.number().int().min(1).max(5), text: z.string().trim().max(2000).optional() });

/** A product review; one per company, the latest replaces the earlier one. */
export async function leaveProductReview(fd: FormData) {
  const { product, back, user, company } = await context(fd);
  if (company.id === product.companyId) redirect(`${back}?review=own`);
  const d = reviewSchema.safeParse({ score: fd.get("score"), text: String(fd.get("text") ?? "") || undefined });
  if (!d.success) redirect(`${back}?review=invalid`);
  const bought = await db.dealItem.count({ where: { productId: product.id, deal: { buyerId: company.id } } });
  await db.productReview.upsert({
    where: { productId_companyId: { productId: product.id, companyId: company.id } },
    create: { productId: product.id, companyId: company.id, userId: user.id, score: d.data.score, text: d.data.text ?? null, verified: bought > 0 },
    update: { userId: user.id, score: d.data.score, text: d.data.text ?? null, verified: bought > 0, createdAt: new Date() },
  });
  revalidatePath(back);
  redirect(`${back}?review=ok#reviews`);
}

const requestSchema = z.object({ kind: z.enum(["SAMPLE", "VISIT", "TEST"]), note: z.string().trim().max(1000).optional() });

/** "Request a sample / viewing / test": lands in the supplier's CRM as a lead with the request. */
export async function requestSample(fd: FormData) {
  const { lang, product, back, company } = await context(fd);
  if (company.id === product.companyId) redirect(back);
  const d = requestSchema.safeParse({ kind: fd.get("kind"), note: String(fd.get("note") ?? "") || undefined });
  if (!d.success) redirect(`${back}?request=invalid`);
  const what = `${t(product.name, lang)}${d.data.note ? ` — ${d.data.note}` : ""}`;
  await touchCrmSafe(product.companyId, company.id, "request", "LEAD", `request${d.data.kind}|${what}`);
  await touchCrmSafe(company.id, product.companyId, "request", "LEAD", `requested${d.data.kind}|${what}`);
  redirect(`${back}?request=ok`);
}
