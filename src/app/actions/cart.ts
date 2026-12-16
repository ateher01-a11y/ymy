"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ensureOwnerKey, getCart, ownerKey } from "@/lib/cart";
import { hasLocale } from "@/lib/i18n";
import { touchCrmSafe } from "@/lib/crm";
import { emit } from "@/lib/webhooks";
import { DELIVERY_METHODS, PAYMENT_METHODS, unitPrice } from "@/lib/pricing";

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");
const qtyOf = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function refresh() {
  revalidatePath("/", "layout");
}

export async function addToCart(fd: FormData) {
  const product = await db.product.findUnique({ where: { id: String(fd.get("productId")) } });
  if (!product || !product.published) return;
  const key = await ensureOwnerKey();
  const qty = Math.max(qtyOf(fd.get("quantity")), Number(product.moq));
  const existing = await db.cartItem.findUnique({ where: { ownerKey_productId: { ownerKey: key, productId: product.id } } });
  if (existing) {
    if (fd.get("quantity")) await db.cartItem.update({ where: { id: existing.id }, data: { quantity: qty } });
  } else {
    await db.cartItem.create({ data: { ownerKey: key, productId: product.id, quantity: qty } });
  }
  refresh();
  if (fd.get("go") === "cart") redirect(`/${langOf(fd)}/cart`);
}

export async function toggleFavorite(fd: FormData) {
  const productId = String(fd.get("productId"));
  if (!(await db.product.findUnique({ where: { id: productId }, select: { id: true } }))) return;
  const key = await ensureOwnerKey();
  const where = { ownerKey_productId: { ownerKey: key, productId } };
  if (await db.favorite.findUnique({ where })) await db.favorite.delete({ where });
  else await db.favorite.create({ data: { ownerKey: key, productId } });
  refresh();
}

/** Cart page form: new quantities and Incoterms for every line, or one line removed. */
export async function updateCart(fd: FormData) {
  const key = await ownerKey();
  if (!key) return;
  const items = await db.cartItem.findMany({ where: { ownerKey: key }, include: { product: true } });
  const remove = String(fd.get("remove") ?? "");
  for (const i of items) {
    if (remove === i.id) {
      await db.cartItem.delete({ where: { id: i.id } });
      continue;
    }
    const q = qtyOf(fd.get(`qty_${i.id}`));
    const inc = String(fd.get(`inc_${i.id}`) ?? "");
    await db.cartItem.update({
      where: { id: i.id },
      data: {
        ...(q ? { quantity: Math.max(q, Number(i.product.moq)) } : {}),
        ...(i.product.incoterms.includes(inc as never) ? { incoterm: inc as never } : {}),
      },
    });
  }
  refresh();
}

export async function clearCart() {
  const key = await ownerKey();
  if (key) await db.cartItem.deleteMany({ where: { ownerKey: key } });
  refresh();
}

const groupSchema = z.object({
  delivery: z.enum(DELIVERY_METHODS),
  payment: z.enum(PAYMENT_METHODS),
  date: z.string().optional(),
  comment: z.string().max(1000).optional(),
});

export type CheckoutState = { error?: "address" | "own" | "empty" | "invalid" };

/** One order (deal) per supplier and currency, with the cart lines as its items. */
export async function checkout(_prev: CheckoutState, fd: FormData): Promise<CheckoutState> {
  const lang = langOf(fd);
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login?next=/${lang}/cart/checkout`);
  const buyer = user.memberships[0]?.company;
  if (!buyer) redirect(`/${lang}/register`);

  const lines = await getCart();
  if (!lines.length) return { error: "empty" };
  const address = String(fd.get("address") ?? "").trim();
  const groups = new Map<string, typeof lines>();
  for (const l of lines) {
    const k = `${l.product.companyId}|${l.product.currency}`;
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  if ([...groups.keys()].some((k) => k.startsWith(`${buyer.id}|`))) return { error: "own" };

  const parsed = new Map<string, z.infer<typeof groupSchema>>();
  for (const k of groups.keys()) {
    const g = groupSchema.safeParse({
      delivery: fd.get(`delivery_${k}`),
      payment: fd.get(`payment_${k}`),
      date: String(fd.get(`date_${k}`) ?? "") || undefined,
      comment: String(fd.get(`comment_${k}`) ?? "") || undefined,
    });
    if (!g.success) return { error: "invalid" };
    if (g.data.delivery !== "PICKUP" && address.length < 5) return { error: "address" };
    parsed.set(k, g.data);
  }

  const created: string[] = [];
  for (const [k, ls] of groups) {
    const g = parsed.get(k)!;
    const priced = ls.map((l) => ({ l, u: unitPrice(l.product, Number(l.quantity))! }));
    const total = priced.reduce((s, { l, u }) => s + u.price * Number(l.quantity), 0);
    const incoterm = (ls[0].incoterm ?? priced[0].u.incoterm) as Prisma.DealCreateInput["incoterm"];
    const deal = await db.deal.create({
      data: {
        buyer: { connect: { id: buyer.id } },
        seller: { connect: { id: ls[0].product.companyId } },
        currency: ls[0].product.currency,
        incoterm,
        goodsTotal: Math.round(total * 100) / 100,
        deliveryMethod: g.delivery,
        deliveryAddress: g.delivery === "PICKUP" ? null : address,
        deliveryDate: g.date ? new Date(g.date) : null,
        paymentMethod: g.payment,
        buyerComment: g.comment ?? null,
        items: {
          create: priced.map(({ l, u }) => ({
            productId: l.productId,
            name: l.product.name as Prisma.InputJsonValue,
            sku: l.product.sku,
            quantity: l.quantity,
            unit: l.product.unit,
            price: u.price,
            oldPrice: u.promo ? u.base : null,
          })),
        },
        events: { create: { userId: user.id, status: "NEGOTIATION", note: `order|${ls.length}` } },
      },
    });
    created.push(deal.id);
    await touchCrmSafe(buyer.id, deal.sellerId, "deal", "NEGOTIATION", `ordered|${deal.id.slice(-6)}`);
    await touchCrmSafe(deal.sellerId, buyer.id, "deal", "NEGOTIATION", `order|${deal.id.slice(-6)}`);
    await emit([buyer.id, deal.sellerId], "deal.status_changed", { dealId: deal.id, status: deal.status });
  }
  await db.cartItem.deleteMany({ where: { id: { in: lines.map((l) => l.id) } } });
  refresh();
  redirect(created.length === 1 ? `/${lang}/deals/${created[0]}` : `/${lang}/account/deals?ordered=${created.length}`);
}
