// Price rules shared by product cards, the cart and checkout.
import { SAFE_DEAL_LIVE } from "@/config/payments";
import { convertKnown, type Rates } from "@/lib/money";

type Tier = { minQty: unknown; price: unknown; incoterm: string };
type Priced = { priceTiers: Tier[]; promoPercent: number | null; promoUntil: Date | null; moq: unknown };

export function promoActive(p: { promoPercent: number | null; promoUntil: Date | null }, now = new Date()) {
  return !!p.promoPercent && p.promoPercent > 0 && (!p.promoUntil || p.promoUntil > now);
}

export function applyPromo(price: number, p: { promoPercent: number | null; promoUntil: Date | null }, now?: Date) {
  return promoActive(p, now) ? Math.round(price * (100 - p.promoPercent!)) / 100 : price;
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
/** What can be chosen today: the safe deal only once an escrow partner is connected (config/payments.ts). */
export const OFFERED_PAYMENTS: PaymentMethod[] = PAYMENT_METHODS.filter((m) => m !== "SAFE_DEAL" || SAFE_DEAL_LIVE);

/** The supplier's minimum order sum in the order's currency, and whether goods of this sum are below it. One rule for the cart and AI agents. */
export function minOrderFor(c: { minOrder: unknown; termsCurrency: string | null }, goods: number, currency: string, rates: Rates) {
  const min = c.minOrder == null ? 0 : convertKnown(Number(c.minOrder), c.termsCurrency ?? currency, currency, rates) ?? 0;
  return { min, below: min > 0 && goods < min - 0.005 };
}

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

/** Unit price and line total after the supplier's discount for the whole order's sum. One rule for the cart and AI agents. */
export function discounted(c: { discounts: unknown; termsCurrency: string | null }, currency: string, unit: number, qty: number, orderGross: number, rates: Rates) {
  const percent = orderDiscount(c, currency, orderGross, rates);
  const price = Math.round(unit * (100 - percent) * 100) / 10000;
  return { percent, price, total: price * qty };
}
export function orderDiscount(c: { discounts: unknown; termsCurrency: string | null }, currency: string, gross: number, rates: Rates) {
  const sum = convertKnown(gross, currency, c.termsCurrency ?? currency, rates);
  return sum == null ? 0 : discountFor(parseDiscounts(c.discounts), sum); // no rate: no discount is promised
}

/** Payment methods a supplier accepts, of those offered today; all of them if it has not said. */
export function acceptedPayments(methods: string[]): PaymentMethod[] {
  const ok = OFFERED_PAYMENTS.filter((m) => methods.includes(m));
  if (ok.length) return ok;
  // A supplier that named only the safe deal is paid by bank transfer until the safe deal opens.
  return methods.includes("SAFE_DEAL") ? ["BANK_TRANSFER"] : [...OFFERED_PAYMENTS];
}
