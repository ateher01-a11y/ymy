"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { needsApproval } from "@/lib/approvals";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ensureOwnerKey, getCart, groupLines, ownerKey } from "@/lib/cart";
import { getMoneyRates, getRates } from "@/lib/queries";
import { hasLocale } from "@/lib/i18n";
import { touchCrmSafe } from "@/lib/crm";
import { emit } from "@/lib/webhooks";
import { DELIVERY_METHODS, PAYMENT_METHODS } from "@/lib/pricing";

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

export type CheckoutState = { error?: "address" | "own" | "empty" | "invalid" | "minOrder" | "payment" };

/** One order (deal) per supplier, currency and delivery term, with the cart lines as its items. */
export async function checkout(_prev: CheckoutState, fd: FormData): Promise<CheckoutState> {
  const lang = langOf(fd);
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login?next=/${lang}/cart/checkout`);
  const buyer = user.memberships[0]?.company;
  if (!buyer) redirect(`/${lang}/register`);

  const [lines, rates, moneyRates] = await Promise.all([getCart(), getRates(), getMoneyRates()]);
  if (!lines.length) return { error: "empty" };
  const address = String(fd.get("address") ?? "").trim();
  const groups = groupLines(lines, rates);
  if (groups.some((g) => g.company.id === buyer.id)) return { error: "own" };
  if (groups.some((g) => g.belowMin)) return { error: "minOrder" };

  const parsed = new Map<string, z.infer<typeof groupSchema>>();
  for (const g of groups) {
    const k = g.key;
    const v = groupSchema.safeParse({
      delivery: fd.get(`delivery_${k}`),
      payment: fd.get(`payment_${k}`),
      date: String(fd.get(`date_${k}`) ?? "") || undefined,
      comment: String(fd.get(`comment_${k}`) ?? "") || undefined,
    });
    if (!v.success) return { error: "invalid" };
    if (!g.payments.includes(v.data.payment)) return { error: "payment" };
    if (v.data.delivery !== "PICKUP" && address.length < 5) return { error: "address" };
    parsed.set(k, v.data);
  }

  const created: string[] = [];
  const member = user.memberships[0];
  let waiting = 0;
  for (const g of groups) {
    const v = parsed.get(g.key)!;
    // One deal per delivery term: an order mixing FOB and EXW lines is two contracts.
    const byTerm = new Map<string, typeof g.rows>();
    for (const r of g.rows) byTerm.set(String(r.incoterm), [...(byTerm.get(String(r.incoterm)) ?? []), r]);
    for (const [incoterm, rows] of byTerm) {
      const goods = Math.round(rows.reduce((a, r) => a + r.total, 0) * 100) / 100;
      // Corporate buying: a member's order over the limit waits for the company's manager before the seller sees it.
      const approval = needsApproval({ role: member.role, spendLimit: member.spendLimit, approvalLimit: buyer.approvalLimit, budgetCurrency: buyer.budgetCurrency }, goods, g.currency, moneyRates) ? "PENDING" : null;
      const deal = await db.deal.create({
        data: {
          buyer: { connect: { id: buyer.id } },
          seller: { connect: { id: g.company.id } },
          currency: g.currency,
          incoterm: incoterm as Prisma.DealCreateInput["incoterm"],
          goodsTotal: goods,
          approval,
          deliveryMethod: v.delivery,
          deliveryAddress: v.delivery === "PICKUP" ? null : address,
          deliveryDate: v.date ? new Date(v.date) : null,
          paymentMethod: v.payment,
          buyerComment: v.comment ?? null,
          items: {
            create: rows.map((r) => ({
              productId: r.l.productId,
              name: r.l.product.name as Prisma.InputJsonValue,
              sku: r.l.product.sku,
              quantity: r.l.quantity,
              unit: r.l.product.unit,
              price: r.price,
              oldPrice: r.price < r.u.base ? r.u.base : null,
            })),
          },
          events: { create: { userId: user.id, status: "NEGOTIATION", note: `order|${rows.length}${g.discount ? ` (−${g.discount}%)` : ""}` } },
        },
      });
      created.push(deal.id);
      if (approval) {
        waiting++;
        await emit([buyer.id], "approval.requested", { dealId: deal.id, link: "/account/spend#approvals" });
        continue;
      }
      await touchCrmSafe(buyer.id, deal.sellerId, "deal", "NEGOTIATION", `ordered|${deal.id.slice(-6)}`);
      await touchCrmSafe(deal.sellerId, buyer.id, "deal", "NEGOTIATION", `order|${deal.id.slice(-6)}`);
      await emit([buyer.id, deal.sellerId], "deal.status_changed", { dealId: deal.id, status: deal.status });
    }
  }
  await db.cartItem.deleteMany({ where: { id: { in: lines.map((l) => l.id) } } });
  refresh();
  redirect(created.length === 1 ? `/${lang}/deals/${created[0]}${waiting ? "?approval=1" : ""}` : `/${lang}/account/deals?ordered=${created.length}${waiting ? `&approval=${waiting}` : ""}`);
}

/** Repeat an order: the deal's catalog positions go back into the buyer's cart with the same quantities and terms. */
export async function repeatOrder(fd: FormData) {
  const lang = langOf(fd);
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  const deal = await db.deal.findUnique({ where: { id: String(fd.get("dealId")) }, include: { items: { include: { product: true } } } });
  if (!deal || !company || deal.buyerId !== company.id) redirect(`/${lang}/account/deals`);
  const key = await ensureOwnerKey();
  for (const i of deal.items) {
    if (!i.product || !i.product.published) continue;
    const qty = Math.max(Number(i.quantity), Number(i.product.moq));
    const incoterm = i.product.incoterms.includes(deal.incoterm) ? deal.incoterm : null;
    await db.cartItem.upsert({
      where: { ownerKey_productId: { ownerKey: key, productId: i.product.id } },
      create: { ownerKey: key, productId: i.product.id, quantity: qty, incoterm },
      update: { quantity: qty, incoterm },
    });
  }
  refresh();
  redirect(`/${lang}/cart?repeat=${deal.id}`);
}
