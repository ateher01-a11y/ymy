/**
 * The buyer's quantity ("50 000 t", "2 000 pcs", "300 m³") turned into a lot of a given product: its units,
 * the price tier that applies, whether it meets the minimum order and how fast the producer can supply it.
 * Delivery for the lot is estimated separately (lib/delivery) with the same quantity.
 */
import { applyPromo } from "@/lib/pricing";

export const QTY_UNITS = ["t", "kg", "pcs", "m3", "m2", "m", "set"] as const;
export type QtyUnit = (typeof QTY_UNITS)[number];
export type Want = { qty: number; unit: QtyUnit | "auto" };

/** Kilograms in one unit of the product; null when the seller gave no weight for a piece-type unit. */
export function unitKg(unit: string, unitWeightKg: unknown): number | null {
  if (unitWeightKg != null && Number(unitWeightKg) > 0) return Number(unitWeightKg);
  if (unit === "t") return 1000;
  if (unit === "kg") return 1;
  return null;
}

/** ?qty=50000&qu=t → { qty: 50000, unit: "t" }; null when no positive quantity was given. */
export function parseWant(qty: unknown, unit: unknown): Want | null {
  const n = typeof qty === "string" ? Number(qty.replace(/\s/g, "").replace(",", ".")) : NaN;
  if (!(n > 0) || n > 1e9) return null;
  const u = typeof unit === "string" && (QTY_UNITS as readonly string[]).includes(unit) ? (unit as QtyUnit) : "auto";
  return { qty: n, unit: u };
}

type Measured = { unit: string; unitWeightKg?: unknown; unitVolumeM3?: unknown };
const PIECES = new Set(["pcs", "set"]);

/** The wanted quantity in the product's own units, or null when it can't be converted (e.g. tonnes of a product sold by the piece without a weight). */
export function toProductUnits(w: Want, p: Measured): number | null {
  let q: number | null = null;
  if (w.unit === "auto" || w.unit === p.unit) q = w.qty;
  else if (w.unit === "t" || w.unit === "kg") {
    const kg = unitKg(p.unit, p.unitWeightKg);
    if (kg) q = (w.qty * (w.unit === "t" ? 1000 : 1)) / kg;
  } else if (w.unit === "m3" && p.unitVolumeM3 != null && Number(p.unitVolumeM3) > 0) q = w.qty / Number(p.unitVolumeM3);
  if (q == null) return null;
  return PIECES.has(p.unit) ? Math.ceil(q - 1e-9) : Math.round(q * 1000) / 1000;
}

type Tiered = Measured & {
  moq: unknown; stock?: unknown; capacityMonth?: unknown; capacityMaxMonth?: unknown; capacityRampDays?: number | null;
  promoPercent: number | null; promoUntil: Date | null;
  priceTiers: { minQty: unknown; price: unknown; incoterm: string }[];
};

export type Supply = { kind: "stock" } | { kind: "months"; months: number } | { kind: "scaleUp"; months: number; rampDays: number } | { kind: "unknown" };

export type Lot = {
  want: Want;
  qty: number; // product units the price and delivery are counted for (at least the minimum order)
  asked: number; // product units the buyer asked for
  belowMoq: boolean;
  moq: number;
  unitPrice: number; // tier price for this quantity, promo applied
  incoterm: string;
  goods: number; // unitPrice × qty, product currency
  tons: number | null;
  supply: Supply;
};

/** How the producer covers the lot: from stock, within N months of current output, or only after scaling up. */
export function supplyFor(p: Tiered, qty: number): Supply {
  const stock = p.stock != null ? Number(p.stock) : 0;
  if (stock >= qty) return { kind: "stock" };
  const month = p.capacityMonth != null ? Number(p.capacityMonth) : 0;
  if (!(month > 0)) return { kind: "unknown" };
  const months = Math.max(1, Math.ceil((qty - stock) / month - 1e-9));
  const max = p.capacityMaxMonth != null ? Number(p.capacityMaxMonth) : 0;
  if (months > 3 && max > month) {
    const ramp = p.capacityRampDays ?? 60;
    const faster = Math.max(1, Math.ceil(ramp / 30 + (qty - stock) / max - 1e-9));
    if (faster < months) return { kind: "scaleUp", months: faster, rampDays: ramp };
  }
  return { kind: "months", months };
}

/** The lot of this product for the buyer's quantity, or null when the quantity can't be expressed in its units. */
export function lotFor(p: Tiered, w: Want, now?: Date): Lot | null {
  const asked = toProductUnits(w, p);
  if (asked == null || !p.priceTiers.length) return null;
  const moq = Number(p.moq ?? 0) || 0;
  const qty = Math.max(asked, moq);
  const tiers = [...p.priceTiers].sort((a, b) => Number(a.minQty) - Number(b.minQty));
  const tier = tiers.filter((x) => Number(x.minQty) <= qty).pop() ?? tiers[0];
  const unitPrice = applyPromo(Number(tier.price), p, now);
  const kg = unitKg(p.unit, p.unitWeightKg);
  return {
    want: w, qty, asked, belowMoq: asked < moq, moq, unitPrice, incoterm: tier.incoterm,
    goods: unitPrice * qty, tons: kg ? (kg * qty) / 1000 : null, supply: supplyFor(p, qty),
  };
}

/** Query string part that carries the quantity to product pages: "qty=50000&qu=t". */
export function wantQuery(w: Want | null) {
  return w ? `qty=${w.qty}${w.unit !== "auto" ? `&qu=${w.unit}` : ""}` : "";
}
