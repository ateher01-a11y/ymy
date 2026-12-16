import type { PrismaClient } from "@prisma/client";

/**
 * Demo promotions and brands (added with the cart step). Applied once to a demo
 * database: runs only if no product has a promotion yet, and touches only demo slugs.
 */
export async function applyDemoExtras(db: PrismaClient) {
  if (await db.product.count({ where: { promoPercent: { not: null } } })) return false;
  const promos: Record<string, number> = { "rebar-b500c": 7, "pvc-resin-sg5": 5, "cotton-denim-12oz": 10 };
  const brands: Record<string, string> = { "hot-rolled-coil-s355": "Anatolia Steel", "rebar-b500c": "Anatolia Steel", "hdpe-film-grade": "YangtzePoly", "pvc-resin-sg5": "YangtzePoly", "cotton-denim-12oz": "Deccan Denim" };
  for (const [slug, promoPercent] of Object.entries(promos)) await db.product.updateMany({ where: { slug }, data: { promoPercent } });
  for (const [slug, brand] of Object.entries(brands)) await db.product.updateMany({ where: { slug, brand: null }, data: { brand } });
  return true;
}
