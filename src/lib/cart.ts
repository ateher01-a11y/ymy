import "server-only";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { acceptedPayments, discountFor, parseDiscounts, unitPrice } from "@/lib/pricing";
import { convert, type Rates } from "@/lib/money";

export const GUEST_COOKIE = "ymy_guest";

/** Who owns the cart and favorites right now; null for a guest without a cookie yet. */
export async function ownerKey(): Promise<string | null> {
  const user = await getCurrentUser();
  if (user) return `u:${user.id}`;
  const g = (await cookies()).get(GUEST_COOKIE)?.value;
  return g ? `g:${g}` : null;
}

/** Same as ownerKey, but creates the guest cookie (server actions only). */
export async function ensureOwnerKey(): Promise<string> {
  const key = await ownerKey();
  if (key) return key;
  const g = randomBytes(16).toString("hex");
  (await cookies()).set(GUEST_COOKIE, g, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 90 });
  return `g:${g}`;
}

/** After sign-in: the guest's cart and favorites move to the user. */
export async function adoptGuest(userId: string) {
  const jar = await cookies();
  const g = jar.get(GUEST_COOKIE)?.value;
  if (!g) return;
  const from = `g:${g}`, to = `u:${userId}`;
  const [items, favs] = await Promise.all([db.cartItem.findMany({ where: { ownerKey: from } }), db.favorite.findMany({ where: { ownerKey: from } })]);
  for (const i of items) {
    await db.cartItem.upsert({
      where: { ownerKey_productId: { ownerKey: to, productId: i.productId } },
      create: { ownerKey: to, productId: i.productId, quantity: i.quantity, incoterm: i.incoterm },
      update: { quantity: i.quantity, incoterm: i.incoterm },
    });
  }
  for (const f of favs) {
    await db.favorite.upsert({ where: { ownerKey_productId: { ownerKey: to, productId: f.productId } }, create: { ownerKey: to, productId: f.productId }, update: {} });
  }
  const lots = await db.rfqFavorite.findMany({ where: { ownerKey: from } });
  for (const f of lots) {
    await db.rfqFavorite.upsert({ where: { ownerKey_rfqId: { ownerKey: to, rfqId: f.rfqId } }, create: { ownerKey: to, rfqId: f.rfqId }, update: {} });
  }
  await db.cartItem.deleteMany({ where: { ownerKey: from } });
  await db.favorite.deleteMany({ where: { ownerKey: from } });
  await db.rfqFavorite.deleteMany({ where: { ownerKey: from } });
  jar.delete(GUEST_COOKIE);
}

export async function getCounts() {
  const key = await ownerKey();
  if (!key) return { cart: 0, favorites: 0 };
  const [cart, favorites] = await Promise.all([db.cartItem.count({ where: { ownerKey: key } }), db.favorite.count({ where: { ownerKey: key } })]);
  return { cart, favorites };
}

export async function getFavoriteIds(): Promise<Set<string>> {
  const key = await ownerKey();
  if (!key) return new Set();
  const rows = await db.favorite.findMany({ where: { ownerKey: key }, select: { productId: true } });
  return new Set(rows.map((r) => r.productId));
}

const productInclude = { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" as const } } };

export async function getCart() {
  const key = await ownerKey();
  if (!key) return [];
  return db.cartItem.findMany({ where: { ownerKey: key, product: { published: true } }, include: { product: { include: productInclude } }, orderBy: { createdAt: "asc" } });
}

export async function getFavorites() {
  const key = await ownerKey();
  if (!key) return [];
  const rows = await db.favorite.findMany({ where: { ownerKey: key, product: { published: true } }, include: { product: { include: productInclude } }, orderBy: { createdAt: "desc" } });
  return rows.map((r) => r.product);
}

export type CartLine = Awaited<ReturnType<typeof getCart>>[number];

/** Lines grouped by supplier and currency: each group becomes a separate order.
 *  Applies the supplier's discount from order sum and checks its minimum order. */
export function groupLines(lines: CartLine[], rates: Rates = {}) {
  const groups = new Map<string, CartLine[]>();
  for (const l of lines) {
    const k = `${l.product.companyId}|${l.product.currency}`;
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  return [...groups.entries()].map(([key, ls]) => {
    const company = ls[0].product.company;
    const currency = ls[0].product.currency;
    const priced = ls.map((l) => ({ l, u: unitPrice(l.product, Number(l.quantity)) })).filter((x) => x.u);
    const gross = priced.reduce((s, { l, u }) => s + u!.price * Number(l.quantity), 0);
    const discount = discountFor(parseDiscounts(company.discounts), convert(gross, currency, company.termsCurrency ?? currency, rates));
    const k = (100 - discount) / 100;
    const rows = priced.map(({ l, u }) => {
      const price = Math.round(u!.price * k * 10000) / 10000;
      return { l, u: u!, price, incoterm: l.incoterm ?? u!.incoterm, total: price * Number(l.quantity) };
    });
    const total = rows.reduce((s, r) => s + r.total, 0);
    const minOrder = company.minOrder != null ? Number(company.minOrder) : 0;
    const minInCurrency = minOrder ? convert(minOrder, company.termsCurrency ?? currency, currency, rates) : 0;
    return {
      key, company, currency, rows, gross, discount, total,
      minOrder: minInCurrency, belowMin: minInCurrency > 0 && gross < minInCurrency,
      payments: acceptedPayments(company.paymentMethods),
    };
  });
}
