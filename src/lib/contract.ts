import { createHash } from "node:crypto";

type Terms = {
  id: string; buyerId: string; sellerId: string; currency: string; incoterm: string; goodsTotal: unknown;
  freight?: unknown; duties?: unknown; insurance?: unknown; bankFees?: unknown; otherCosts?: unknown;
  paymentMethod?: string | null; deliveryMethod?: string | null; deliveryAddress?: string | null; deliveryDate?: Date | null;
  claimDays?: number | null; arbitration?: string | null;
  items?: { productId?: string | null; name?: unknown; quantity: unknown; price: unknown; unit?: string | null }[];
};

const n = (v: unknown) => (v == null ? null : Number(v));

/** Canonical terms of the contract: what both sides sign. Any change here makes earlier signatures stale. */
export function contractTerms(d: Terms) {
  return {
    deal: d.id, buyer: d.buyerId, seller: d.sellerId, currency: d.currency, incoterm: d.incoterm,
    goods: n(d.goodsTotal), freight: n(d.freight), duties: n(d.duties), insurance: n(d.insurance), bankFees: n(d.bankFees), otherCosts: n(d.otherCosts),
    payment: d.paymentMethod ?? null, delivery: d.deliveryMethod ?? null, address: d.deliveryAddress ?? null, date: d.deliveryDate ? d.deliveryDate.toISOString().slice(0, 10) : null,
    claimDays: d.claimDays ?? null, arbitration: d.arbitration ?? null,
    items: (d.items ?? []).map((i) => ({ product: i.productId ?? null, name: i.name ?? null, qty: n(i.quantity), price: n(i.price), unit: i.unit ?? null })),
  };
}

export function contractHash(d: Terms) {
  return createHash("sha256").update(JSON.stringify(contractTerms(d))).digest("hex");
}
