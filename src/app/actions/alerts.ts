"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COMPARE_COOKIE, COMPARE_MAX, filterOf, idList } from "@/lib/alerts";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasLocale } from "@/lib/i18n";
import { getProducts } from "@/lib/queries";

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");
const back = (fd: FormData, lang: string) => {
  const b = String(fd.get("back") ?? "");
  return b.startsWith(`/${lang}/`) ? b : `/${lang}/compare`;
};

/** Adds a product to the comparison (up to four; the oldest drops out) or removes it. */
export async function toggleCompare(fd: FormData) {
  const lang = langOf(fd);
  const id = String(fd.get("productId") ?? "");
  const jar = await cookies();
  let ids = idList(jar.get(COMPARE_COOKIE)?.value);
  ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-COMPARE_MAX);
  jar.set(COMPARE_COOKIE, ids.join("."), { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax" });
  revalidatePath("/", "layout");
  redirect(back(fd, lang));
}

export async function clearCompare(fd: FormData) {
  (await cookies()).delete(COMPARE_COOKIE);
  redirect(`/${langOf(fd)}/compare`);
}

async function member(lang: string, next: string) {
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  if (!user || !company) redirect(`/${lang}/login?next=${encodeURIComponent(next)}`);
  return { user, company };
}

/** Saves the catalog filters; new goods matching them are reported daily. */
export async function saveSearch(fd: FormData) {
  const lang = langOf(fd);
  const query = String(fd.get("query") ?? "").replace(/^\?/, "").slice(0, 500);
  const { user, company } = await member(lang, `/${lang}/catalog?${query}`);
  const f = filterOf(query);
  const name = String(fd.get("name") ?? "").trim().slice(0, 80) || [f.q, f.categorySlug, f.hs, f.origin].filter(Boolean).join(" · ") || "—";
  const count = (await getProducts(f)).length;
  await db.savedSearch.create({ data: { companyId: company.id, userId: user.id, name, query, lastCount: count } });
  redirect(`/${lang}/account/alerts?saved=search`);
}

export async function deleteSearch(fd: FormData) {
  const lang = langOf(fd);
  const { company } = await member(lang, `/${lang}/account/alerts`);
  await db.savedSearch.deleteMany({ where: { id: String(fd.get("id") ?? ""), companyId: company.id } });
  redirect(`/${lang}/account/alerts`);
}

/** "Tell me when the price is at most X": one alert per company and product; saving again re-arms it. */
export async function setPriceAlert(fd: FormData) {
  const lang = langOf(fd);
  const productId = String(fd.get("productId") ?? "");
  const product = await db.product.findUnique({ where: { id: productId }, select: { id: true, slug: true, currency: true } });
  if (!product) redirect(`/${lang}/catalog`);
  const { company } = await member(lang, `/${lang}/products/${product.slug}`);
  const target = Number(String(fd.get("target") ?? "").replace(",", "."));
  if (!Number.isFinite(target) || target <= 0) redirect(`/${lang}/products/${product.slug}?alert=bad#price-alert`);
  const currency = String(fd.get("currency") ?? product.currency).toUpperCase().slice(0, 10);
  await db.priceAlert.upsert({
    where: { companyId_productId: { companyId: company.id, productId } },
    create: { companyId: company.id, productId, targetPrice: target, currency },
    update: { targetPrice: target, currency, firedAt: null },
  });
  redirect(`/${lang}/products/${product.slug}?alert=1#price-alert`);
}

export async function deletePriceAlert(fd: FormData) {
  const lang = langOf(fd);
  const { company } = await member(lang, `/${lang}/account/alerts`);
  await db.priceAlert.deleteMany({ where: { id: String(fd.get("id") ?? ""), companyId: company.id } });
  redirect(`/${lang}/account/alerts`);
}
