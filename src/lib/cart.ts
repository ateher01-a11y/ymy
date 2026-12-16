import "server-only";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { unitPrice } from "@/lib/pricing";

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
  await db.cartItem.deleteMany({ where: { ownerKey: from } });
  await db.favorite.deleteMany({ where: { ownerKey: from } });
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

/** Lines grouped by supplier and currency: each group becomes a separate order. */
export function groupLines(lines: CartLine[]) {
  const groups = new Map<string, CartLine[]>();
  for (const l of lines) {
    const k = `${l.product.companyId}|${l.product.currency}`;
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  return [...groups.entries()].map(([key, ls]) => {
    const rows = ls.map((l) => {
      const u = unitPrice(l.product, Number(l.quantity))!;
      return { l, u, incoterm: l.incoterm ?? u.incoterm, total: u.price * Number(l.quantity) };
    });
    return { key, company: ls[0].product.company, currency: ls[0].product.currency, rows, total: rows.reduce((s, r) => s + r.total, 0) };
  });
}

