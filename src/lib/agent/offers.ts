import "server-only";
import { urlKey } from "@/lib/slug";
/**
 * Offer search shared by the site assistant, the MCP server and the agent API:
 * products matching the words, priced for the buyer's lot, delivered to the buyer's city with
 * duties and every cost of the cost sheet, ranked by the full ("turnkey") price.
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { convert } from "@/lib/money";
import { t, type Locale } from "@/lib/i18n";
import { cityById, cityName, CITIES, type City } from "@/lib/geo";
import { lotFor, type QtyUnit, type Want } from "@/lib/lot";
import { applyPromo } from "@/lib/pricing";
import { deliveryContext, estimateDelivery } from "@/lib/delivery";
import { getTariffData } from "@/lib/duties-server";
import { dutyFor, territoryOf } from "@/lib/duties";
import { costContext, productSheet } from "@/lib/landed-cost-server";
import { stem } from "@/lib/agent/parse";
import { inCategory } from "@/lib/goods";

export type OfferQuery = {
  query?: string;
  words?: string[];
  category?: string;
  origin?: string;
  supplierId?: string;
  productIds?: string[];
  qty?: number | null;
  unit?: QtyUnit | "auto" | null;
  city?: string | null; // city id from list_cities
  deadline?: Date | null;
  currency?: string; // currency to show totals in, default USD
  verifiedOnly?: boolean;
  inStock?: boolean;
  sort?: "landed" | "price" | "fastest" | "relevance";
  limit?: number;
  lang?: Locale;
};

const include = { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" as const } } };
type Row = Prisma.ProductGetPayload<{ include: typeof include }>;

export const siteBase = () =>
  (process.env.PUBLIC_URL ?? process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");

/** City by id or by name in any case form ("Казань", "kazan", "Kazan"). */
export function resolveCity(v: string | null | undefined): City | null {
  if (!v) return null;
  const byId = cityById(v.trim().toLowerCase());
  if (byId) return byId;
  const n = v.trim().toLowerCase().replace(/ё/g, "е");
  return CITIES.find((c) => c.ru.toLowerCase().replace(/ё/g, "е") === n || c.en.toLowerCase() === n) ?? CITIES.find((c) => n.length >= 4 && (c.ru.toLowerCase().startsWith(n.slice(0, -1)) || c.en.toLowerCase().startsWith(n))) ?? null;
}

/** Product ids whose name, brand, category or HS code match the words, most matching words first. */
async function matchIds(words: string[]): Promise<string[] | undefined> {
  const ws = words.map((w) => stem(w)).filter((w) => w.length >= 2).slice(0, 8);
  if (!ws.length) return undefined;
  const like = ws.map((w) => `%${w}%`);
  const rows = await db.$queryRaw<{ id: string; hay: string }[]>`
    SELECT p.id, lower(p.name::text || ' ' || coalesce(p.brand, '') || ' ' || concat(c.name::text, ' ', g.name::text, ' ', s.name::text) || ' ' || coalesce(p."hsCode", '') || ' ' || coalesce(p.sku, '')) AS hay
    FROM "Product" p JOIN "Category" c ON c.id = p."categoryId" LEFT JOIN "Category" g ON g.id = c."parentId" LEFT JOIN "Category" s ON s.id = g."parentId"
    WHERE p.published AND (p.name::text ILIKE ANY(${like}) OR coalesce(p.brand, '') ILIKE ANY(${like}) OR c.name::text ILIKE ANY(${like}) OR g.name::text ILIKE ANY(${like}) OR s.name::text ILIKE ANY(${like}) OR coalesce(p."hsCode", '') ILIKE ANY(${like}))`;
  const scored = rows.map((r) => ({ id: r.id, n: ws.filter((w) => r.hay.includes(w)).length }));
  const top = Math.max(0, ...scored.map((s) => s.n));
  // Keep products that match as many words as the best ones (or at least two when the request had several words).
  const need = ws.length >= 2 ? Math.max(Math.min(top, 2), 1) : 1;
  return scored.filter((s) => s.n >= need).sort((a, b) => b.n - a.n).map((s) => s.id);
}

const round = (n: number) => (Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 100) / 100);

export type Offer = ReturnType<typeof shape>;

function shape(p: Row, lang: Locale, extra: { lot: ReturnType<typeof lotFor>; delivery: ReturnType<typeof estimateDelivery> | null; sheet: ReturnType<typeof productSheet> | null; show: string; rates: Record<string, number>; deadline?: Date | null; base: string }) {
  const { lot, delivery: e, sheet, show, rates } = extra;
  const cur = p.currency;
  const to = (v: number) => round(convert(v, cur, show, rates));
  const days = sheet?.days ?? (e ? e.days + (p.leadTimeDays ?? 14) : null);
  const ready = days != null ? new Date(Date.now() + days * 86_400_000) : null;
  return {
    id: p.id,
    slug: p.slug,
    name: t(p.name, lang),
    url: `${extra.base}/${lang}/products/${p.slug}`,
    /** An invented offer of a demo company: shows how the portal works, can't be bought. */
    example: p.company.demo,
    category: p.category.slug,
    hsCode: p.hsCode,
    origin: p.originCountry,
    supplier: { id: p.company.id, slug: p.company.slug, name: p.company.name, country: p.company.country, city: p.company.city, verified: p.company.verified, rating: p.company.rating == null ? null : Number(p.company.rating), dealsDone: p.company.dealsDone, url: `${extra.base}/${lang}/companies/${urlKey(p.company)}` },
    unit: p.unit,
    moq: Number(p.moq),
    stock: p.stock == null ? null : Number(p.stock),
    currency: cur,
    priceTiers: p.priceTiers.map((x) => ({ minQty: Number(x.minQty), price: round(applyPromo(Number(x.price), p)), incoterm: x.incoterm })),
    lot: lot && { quantity: lot.qty, asked: lot.asked, belowMoq: lot.belowMoq, unitPrice: round(lot.unitPrice), incoterm: lot.incoterm, goods: round(lot.goods), tons: lot.tons == null ? null : round(lot.tons), supply: lot.supply },
    delivery: e && { to: cityName(e.city, lang), from: cityName(e.from, lang), mode: e.mode, distanceKm: e.distance, transitDays: e.days, perUnit: round(e.perUnit), total: round(e.perUnit * e.lot.qty), source: e.source, carrier: e.carrier ?? null },
    landed: sheet && {
      currency: show,
      goods: to(sheet.goods),
      extraCosts: to(sheet.buyerExtra),
      total: to(sheet.total),
      perUnit: to(sheet.total / (lot?.qty ?? e?.lot.qty ?? 1)),
      importVat: to(sheet.vat),
      days: sheet.days,
      sanctions: sheet.sanctions,
      certificates: sheet.certs,
      lines: sheet.lines.filter((l) => !l.info && !l.optional && l.payer === "buyer" && (l.amount ?? 0) > 0).map((l) => ({ item: l.id, group: l.group, amount: to(l.amount ?? 0) })),
    },
    readyBy: ready ? ready.toISOString().slice(0, 10) : null,
    meetsDeadline: extra.deadline && ready ? ready <= extra.deadline : null,
  };
}

/** Offers for a request, priced for the lot and delivered to the city; best full price first. */
export async function findOffers(q: OfferQuery) {
  const lang = q.lang ?? "en";
  const limit = Math.min(Math.max(q.limit ?? 10, 1), 50);
  const words = q.words?.length ? q.words : (q.query ?? "").split(/\s+/).filter((w) => w.length >= 2);
  const ids = q.productIds ?? (await matchIds(words));
  if (ids && !ids.length) return { city: null, want: null, total: 0, offers: [] as Offer[] };
  const city = resolveCity(q.city);
  const where: Prisma.ProductWhereInput = {
    published: true,
    company: { blocked: false, ...(q.verifiedOnly ? { verified: true } : {}) },
    ...(ids ? { id: { in: ids.slice(0, 400) } } : {}),
    ...(q.category ? { category: inCategory(q.category) } : {}),
    ...(q.origin ? { originCountry: q.origin.toUpperCase() } : {}),
    ...(q.supplierId ? { companyId: q.supplierId } : {}),
    ...(q.inStock ? { stock: { gt: 0 } } : {}),
  };
  let rows = await db.product.findMany({ where, include, take: 400, orderBy: { updatedAt: "desc" } });
  if (ids) {
    const rank = new Map(ids.map((id, i) => [id, i]));
    rows.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  }
  const want: Want | null = q.qty && q.qty > 0 ? { qty: q.qty, unit: (q.unit ?? "auto") as Want["unit"] } : null;
  const lots = new Map(rows.map((p) => [p.id, lotFor(p, want ?? { qty: Number(p.moq) || 1, unit: "auto" })] as const));
  if (want) rows = rows.filter((p) => lots.get(p.id));

  const ctx = city ? await deliveryContext(city.id) : null;
  const tariff = ctx ? await getTariffData(territoryOf(ctx.to.country), rows.map((p) => p.hsCode)) : null;
  const cc = ctx ? await costContext() : null;
  const show = q.currency ?? "USD";
  const rates = ctx?.rates ?? Object.fromEntries((await db.currencyRate.findMany()).map((r) => [r.quote, Number(r.perUsd)]));
  const base = siteBase();

  const offers = rows.map((p) => {
    const lot = lots.get(p.id) ?? null;
    const e = ctx ? estimateDelivery(p, ctx.to, ctx.rates, ctx.offers, ctx.card, lot?.qty) : null;
    const sheet = ctx && cc && e && lot ? productSheet(p, { goods: lot.goods, incoterm: lot.incoterm, e, duty: dutyFor(ctx.to.country, p.originCountry, p.hsCode, tariff), rates: ctx.rates, cc, supply: lot.supply }) : null;
    return shape(p, lang, { lot, delivery: e, sheet, show, rates, deadline: q.deadline, base });
  });

  const usd = (o: Offer) => o.landed?.total ?? (o.lot ? convert(o.lot.goods, o.currency, show, rates) : Infinity);
  const sort = q.sort ?? (city ? "landed" : ids ? "relevance" : "price");
  if (sort === "landed" || sort === "price") offers.sort((a, b) => (sort === "landed" ? usd(a) - usd(b) : convert(a.lot?.unitPrice ?? Infinity, a.currency, show, rates) - convert(b.lot?.unitPrice ?? Infinity, b.currency, show, rates)));
  if (sort === "fastest") offers.sort((a, b) => (a.landed?.days ?? 999) - (b.landed?.days ?? 999));
  // Offers that meet the deadline first, keeping the order inside each group.
  if (q.deadline) offers.sort((a, b) => Number(b.meetsDeadline === true) - Number(a.meetsDeadline === true));
  return { city, want, total: offers.length, offers: offers.slice(0, limit) };
}

/** One product with its full price for a lot and city (by slug or id). */
export async function productOffer(idOrSlug: string, o: Omit<OfferQuery, "query" | "words" | "limit" | "productIds"> = {}) {
  const p = await db.product.findFirst({ where: { OR: [{ slug: idOrSlug }, { id: idOrSlug }], published: true, company: { blocked: false } }, include });
  if (!p) return null;
  const r = await findOffers({ ...o, productIds: [p.id], limit: 1 });
  return { product: p, offer: r.offers[0] ?? null, city: r.city };
}
