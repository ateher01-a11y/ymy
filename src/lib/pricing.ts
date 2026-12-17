// Price rules shared by product cards, the cart and checkout.

type Tier = { minQty: unknown; price: unknown; incoterm: string };
type Priced = { priceTiers: Tier[]; promoPercent: number | null; promoUntil: Date | null; moq: unknown };

export function promoActive(p: { promoPercent: number | null; promoUntil: Date | null }, now = new Date()) {
  return !!p.promoPercent && p.promoPercent > 0 && (!p.promoUntil || p.promoUntil > now);
}

export function applyPromo(price: number, p: { promoPercent: number | null; promoUntil: Date | null }) {
  return promoActive(p) ? Math.round(price * (100 - p.promoPercent!)) / 100 : price;
}

/** The tier that applies to a quantity: the one with the biggest minimum not above it. */
export function tierFor<T extends Tier>(tiers: T[], qty: number): T | undefined {
  const sorted = [...tiers].sort((a, b) => Number(a.minQty) - Number(b.minQty));
  let hit = sorted[0];
  for (const t of sorted) if (Number(t.minQty) <= qty) hit = t;
  return hit;
}

/** Unit price for a quantity, before and after the promotion. */
export function unitPrice(p: Priced, qty: number) {
  const tier = tierFor(p.priceTiers, qty);
  if (!tier) return null;
  const base = Number(tier.price);
  return { base, price: applyPromo(base, p), incoterm: tier.incoterm, promo: promoActive(p) };
}

export const DELIVERY_METHODS = ["SUPPLIER", "PICKUP", "CARRIER"] as const;
export const PAYMENT_METHODS = ["SAFE_DEAL", "BANK_TRANSFER", "LC", "DEFERRED", "CARD_ON_DELIVERY", "CASH"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type OrderDiscount = { from: number; percent: number };

/** Supplier's discount ladder from its JSON field, sorted by threshold. */
export function parseDiscounts(v: unknown): OrderDiscount[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => ({ from: Number((x as OrderDiscount).from), percent: Number((x as OrderDiscount).percent) }))
    .filter((x) => x.from > 0 && x.percent > 0 && x.percent < 100)
    .sort((a, b) => a.from - b.from);
}

/** The discount percent an order of this sum earns (0 if none). */
export function discountFor(ladder: OrderDiscount[], sum: number) {
  let pct = 0;
  for (const d of ladder) if (sum >= d.from) pct = d.percent;
  return pct;
}

/** Payment methods a supplier accepts; all of them if it has not said. */
export function acceptedPayments(methods: string[]): PaymentMethod[] {
  const ok = methods.filter((m): m is PaymentMethod => (PAYMENT_METHODS as readonly string[]).includes(m));
  return ok.length ? ok : [...PAYMENT_METHODS];
}
