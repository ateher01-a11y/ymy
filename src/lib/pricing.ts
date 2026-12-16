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
export const PAYMENT_METHODS = ["SAFE_DEAL", "BANK_TRANSFER", "LC", "DEFERRED", "CARD_ON_DELIVERY"] as const;
