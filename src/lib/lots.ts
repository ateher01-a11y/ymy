import "server-only";
import { connection } from "next/server";
import type { Prisma } from "@prisma/client";
import { cacheLife, cacheTag } from "next/cache";
import { db, plain } from "@/lib/db";
import { defaultFx } from "@/lib/fx-server";
import { oneLang, type Locale } from "@/lib/i18n";
import { getCurrentUser } from "@/lib/auth";
import { ownerKey } from "@/lib/cart";
import { landed } from "@/lib/tender";
import type { Rates } from "@/lib/money";
import { CATALOG_TAG, MARKET_TAG, inCategory } from "@/lib/goods";

export const LOT_TABS = ["all", "hot", "mine", "fav", "one", "archive"] as const;
export type LotTab = (typeof LOT_TABS)[number];
export const LOT_SORTS = ["name", "items", "buyer", "start", "current", "published", "left"] as const;
export type LotSort = (typeof LOT_SORTS)[number];
export const DELIVERY_BY = ["SUPPLIER", "BUYER", "CARRIER"] as const;

export type LotFilter = {
  tab?: LotTab; categorySlug?: string; q?: string; country?: string;
  priceMin?: number; priceMax?: number; sort?: LotSort; dir?: "asc" | "desc"; excludeId?: string; take?: number;
};

export type DocLink = { title: string; url: string };
export function parseDocs(v: Prisma.JsonValue | null): DocLink[] {
  if (!Array.isArray(v)) return [];
  return (v as DocLink[]).filter((d) => d && typeof d.url === "string" && /^https?:\/\//.test(d.url)).map((d) => ({ title: String(d.title || d.url), url: d.url }));
}

export function isArchived(r: { status: string; closesAt: Date }, now = new Date()) {
  return r.status !== "OPEN" || r.closesAt <= now;
}

/** Whole days left until the lot closes (0 on the last day and after). */
export function daysLeft(closesAt: Date, now = new Date()) {
  return Math.max(0, Math.floor((closesAt.getTime() - now.getTime()) / 86_400_000));
}

type BidLike = Parameters<typeof landed>[0] & { status: string };
/** Current price per unit: the best active bid in an open auction (lowest landed when buying, highest when selling), otherwise the start price. */
export function currentPrice(r: { format: string; direction?: string; targetPrice: unknown; currency: string; bids: BidLike[] }, rates: Rates) {
  const start = r.targetPrice != null ? Number(r.targetPrice) : null;
  if (r.format !== "OPEN_AUCTION") return { price: start, fromBids: false };
  const active = r.bids.filter((b) => b.status === "ACTIVE" || b.status === "WON");
  if (!active.length) return { price: start, fromBids: false };
  if (r.direction === "SELL") return { price: Math.max(...active.map((b) => landed(b, r.currency, rates).goods)), fromBids: true };
  return { price: Math.min(...active.map((b) => landed(b, r.currency, rates).perUnit)), fromBids: true };
}

export async function getLotFavoriteIds(): Promise<Set<string>> {
  const key = await ownerKey();
  if (!key) return new Set();
  return new Set((await db.rfqFavorite.findMany({ where: { ownerKey: key }, select: { rfqId: true } })).map((f) => f.rfqId));
}

/** Lots for the auction table: tabs, category, search, customer country, start-price range and column sort. */
export async function getLots(f: LotFilter, rates: Rates) {
  await connection();
  const user = await getCurrentUser();
  const companyId = user?.memberships[0]?.companyId;
  const favs = f.tab === "fav" ? [...(await getLotFavoriteIds())] : [];
  return findLots(f, rates, companyId, favs);
}

async function findLots(f: LotFilter, rates: Rates, companyId: string | undefined, favs: string[]) {
  const now = new Date();
  const open: Prisma.RfqWhereInput = { status: "OPEN", closesAt: { gt: now } };
  const where: Prisma.RfqWhereInput = {
    buyer: { blocked: false },
    status: { not: "DRAFT" },
    ...(f.tab === "archive" ? { OR: [{ status: { not: "OPEN" } }, { closesAt: { lte: now } }] } : f.tab === "mine" || f.tab === "fav" ? {} : open),
    ...(f.tab === "hot" ? { hot: true } : {}),
    ...(f.tab === "one" ? { oneOff: true } : {}),
    ...(f.tab === "mine" ? { OR: [{ buyerId: companyId ?? "-" }, { bids: { some: { supplierId: companyId ?? "-" } } }] } : {}),
    ...(f.tab === "fav" ? { id: { in: favs } } : {}),
    ...(f.excludeId ? { id: { not: f.excludeId } } : {}),
    ...(f.categorySlug ? { category: inCategory(f.categorySlug) } : {}),
    ...(f.q ? { OR: [{ title: { contains: f.q, mode: "insensitive" } }, { items: { some: { name: { contains: f.q, mode: "insensitive" } } } }] } : {}),
    ...(f.country ? { destCountry: f.country } : {}),
    ...(f.priceMin != null || f.priceMax != null ? { targetPrice: { gte: f.priceMin, lte: f.priceMax } } : {}),
  };
  const rows = await db.rfq.findMany({
    where,
    include: { buyer: true, category: true, bids: true, _count: { select: { items: true, bids: true } } },
    orderBy: [{ hot: "desc" }, { createdAt: "desc" }],
    take: 300,
  });
  const lots = rows.map((r) => ({
    r,
    positions: r._count.items || 1,
    current: currentPrice(r, rates).price,
    left: daysLeft(r.closesAt, now),
    archived: isArchived(r, now),
  }));
  if (f.sort) {
    const key: Record<LotSort, (x: (typeof lots)[number]) => string | number> = {
      name: (x) => x.r.title.toLowerCase(),
      items: (x) => x.positions,
      buyer: (x) => x.r.buyer.name.toLowerCase(),
      start: (x) => (x.r.targetPrice != null ? Number(x.r.targetPrice) : Infinity),
      current: (x) => x.current ?? Infinity,
      published: (x) => x.r.createdAt.getTime(),
      left: (x) => x.r.closesAt.getTime(),
    };
    const k = key[f.sort];
    const sign = f.dir === "desc" ? -1 : 1;
    lots.sort((a, b) => (k(a) < k(b) ? -sign : k(a) > k(b) ? sign : 0));
  }
  return f.take ? lots.slice(0, f.take) : lots;
}
export type LotRow = Awaited<ReturnType<typeof getLots>>[number];

/** What the lot table shows of a lot (the full rows of getLots fit it). */
export type LotTableRow = Omit<LotRow, "r"> & {
  r: Pick<LotRow["r"], "id" | "slug" | "hot" | "title" | "format" | "oneOff" | "destCountry" | "destination" | "targetPrice" | "currency" | "unit" | "createdAt">
    & { category: { name: Prisma.JsonValue } | null; buyer: { id: string; slug: string | null; name: string; demo: boolean }; _count: { bids: number } };
};

/**
 * The auction's default view (all open lots, no filters, no visitor) from the data cache, in one language: the
 * lots, the sections and the customers' countries for the filters. Prerendered so the lots are in the first HTML
 * response; refreshed hourly, on a new lot and with the demo switch. Days left are counted at the time of the read.
 */
export async function defaultLots(lang: Locale) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG, MARKET_TAG);
  const { rates } = await defaultFx(lang);
  const [lots, countries] = await Promise.all([
    findLots({ tab: "all" }, rates, undefined, []),
    db.rfq.findMany({ where: { status: "OPEN" }, distinct: ["destCountry"], select: { destCountry: true } }),
  ]);
  const rows: LotTableRow[] = lots.map(({ r, ...x }) => ({
    ...x,
    r: {
      id: r.id, slug: r.slug, hot: r.hot, title: r.title, format: r.format, oneOff: r.oneOff, destCountry: r.destCountry, destination: r.destination,
      targetPrice: r.targetPrice, currency: r.currency, unit: r.unit, createdAt: r.createdAt,
      category: r.category && { name: oneLang(r.category.name, lang) }, buyer: { id: r.buyer.id, slug: r.buyer.slug, name: r.buyer.name, demo: r.buyer.demo }, _count: { bids: r._count.bids },
    },
  }));
  return { lots: plain(rows), countries: countries.map((c) => c.destCountry) };
}

/** Counts for the "my lots" and "favorite lots" tabs. */
export async function getLotCounts() {
  await connection();
  const user = await getCurrentUser();
  const companyId = user?.memberships[0]?.companyId;
  const [mine, fav] = await Promise.all([
    companyId ? db.rfq.count({ where: { OR: [{ buyerId: companyId }, { bids: { some: { supplierId: companyId } } }] } }) : 0,
    getLotFavoriteIds().then((s) => s.size),
  ]);
  return { mine, fav };
}
