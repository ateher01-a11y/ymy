import "server-only";
import { connection } from "next/server";
import { db } from "@/lib/db";
import type { Rates } from "@/lib/money";

// All reads here are fresh per request (marketplace data changes constantly).
// Callers render them inside <Suspense>.

export async function getRates(): Promise<Rates> {
  await connection();
  const rows = await db.currencyRate.findMany();
  return Object.fromEntries(rows.map((r) => [r.quote, Number(r.perUsd)]));
}

export async function getCategories() {
  await connection();
  return db.category.findMany({
    where: { parentId: null },
    orderBy: { sort: "asc" },
    include: { _count: { select: { products: true } } },
  });
}

export async function getProducts(opts: { categorySlug?: string; take?: number } = {}) {
  await connection();
  return db.product.findMany({
    where: { published: true, ...(opts.categorySlug ? { category: { slug: opts.categorySlug } } : {}) },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } },
    orderBy: { createdAt: "desc" },
    take: opts.take,
  });
}

export async function getOpenRfqs(take?: number) {
  await connection();
  return db.rfq.findMany({
    where: { status: "OPEN", closesAt: { gt: new Date() } },
    include: { buyer: true, category: true, _count: { select: { bids: true } } },
    orderBy: { closesAt: "asc" },
    take,
  });
}

export async function getLogisticsOffers(opts: { hotOnly?: boolean; take?: number } = {}) {
  await connection();
  return db.logisticsOffer.findMany({
    where: opts.hotOnly ? { hot: true } : {},
    include: { carrier: true },
    orderBy: [{ hot: "desc" }, { departsAt: "asc" }],
    take: opts.take,
  });
}

export async function getStats() {
  await connection();
  const [products, companies, routes] = await Promise.all([
    db.product.count({ where: { published: true } }),
    db.company.count({ where: { verified: true } }),
    db.logisticsOffer.count(),
  ]);
  return { products, companies, routes };
}
