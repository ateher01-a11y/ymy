import { db } from "@/lib/db";
import { convert } from "@/lib/money";
import { unitPrice } from "@/lib/pricing";
import { getProducts, getRates, type ProductFilter } from "@/lib/queries";
import { emit } from "@/lib/webhooks";

export const COMPARE_COOKIE = "ymy_compare";
export const SEEN_COOKIE = "ymy_seen";
export const COMPARE_MAX = 4;
export const SEEN_MAX = 12;

export const idList = (v: string | undefined) => (v ?? "").split(".").filter((x) => /^[a-z0-9]{8,40}$/i.test(x));

/** Catalog filters kept by a saved search, read back from its query string. */
export function filterOf(query: string): ProductFilter {
  const sp = new URLSearchParams(query);
  const s = (k: string) => sp.get(k) || undefined;
  return { q: s("q"), categorySlug: s("category"), hs: s("hs")?.replace(/\D/g, "") || undefined, origin: s("origin"), incoterm: s("incoterm"), companyId: s("supplier"), promo: sp.get("promo") === "1" };
}

/** Price of the minimum order, promotion included, in the product's currency. */
export const entryPrice = (p: Parameters<typeof unitPrice>[0]) => unitPrice(p, Number(p.moq))?.price ?? null;

/**
 * Daily run: price alerts whose product reached the target price fire once; saved searches report goods added
 * since the last run. Both notify the company (in-app, email, webhooks).
 */
export async function runAlerts() {
  const rates = await getRates();
  let prices = 0;
  let searches = 0;
  const alerts = await db.priceAlert.findMany({ where: { firedAt: null } });
  const products = await db.product.findMany({ where: { id: { in: alerts.map((a) => a.productId) } }, include: { priceTiers: true } });
  for (const a of alerts) {
    const p = products.find((x) => x.id === a.productId);
    const price = p ? entryPrice(p) : null;
    if (!p || price == null) continue;
    if (convert(price, p.currency, a.currency, rates) <= Number(a.targetPrice) + 0.005) {
      await db.priceAlert.update({ where: { id: a.id }, data: { firedAt: new Date() } });
      await emit([a.companyId], "alert.price", { link: `/products/${p.slug}`, productId: p.id });
      prices++;
    }
  }
  for (const s of await db.savedSearch.findMany()) {
    const found = await getProducts(filterOf(s.query));
    const fresh = found.filter((p) => p.createdAt > s.lastRunAt).length;
    await db.savedSearch.update({ where: { id: s.id }, data: { lastCount: found.length, lastRunAt: new Date() } });
    if (fresh > 0) {
      await emit([s.companyId], "alert.search", { link: `/catalog?${s.query}`, count: fresh, name: s.name });
      searches++;
    }
  }
  return { prices, searches };
}
