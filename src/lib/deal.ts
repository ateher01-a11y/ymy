import type { DealStatus } from "@prisma/client";

export type Side = "buyer" | "seller";

/** The normal path of a deal, in order. DISPUTE and CANCELLED sit outside it. */
export const FLOW: DealStatus[] = ["NEGOTIATION", "CONTRACT", "PAYMENT", "PRODUCTION", "IN_TRANSIT", "DELIVERED", "CLOSED"];

/** Who moves the deal to the next stage: the party whose obligation the stage records. */
const NEXT_BY: Partial<Record<DealStatus, Side[]>> = {
  NEGOTIATION: ["buyer", "seller"], // contract agreed
  CONTRACT: ["buyer"], // buyer starts paying
  PAYMENT: ["seller"], // seller has the money / L/C and starts production
  PRODUCTION: ["seller"], // goods shipped
  IN_TRANSIT: ["buyer"], // goods received
  DELIVERED: ["buyer"], // buyer accepts and closes
};

export function nextStatus(status: DealStatus): DealStatus | null {
  const i = FLOW.indexOf(status);
  return i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null;
}

export function canAdvance(status: DealStatus, side: Side) {
  return !!nextStatus(status) && (NEXT_BY[status] ?? []).includes(side);
}

export const canDispute = (s: DealStatus) => ["PAYMENT", "PRODUCTION", "IN_TRANSIT", "DELIVERED"].includes(s);
export const canCancel = (s: DealStatus) => ["NEGOTIATION", "CONTRACT", "PAYMENT"].includes(s);
/** Before the contract either side edits costs directly; the other side then agrees to the contract. */
export const costsEditable = (s: DealStatus) => s === "NEGOTIATION";
/** After the contract a cost change is only a proposal the other side accepts or rejects. */
export const costsProposable = (s: DealStatus) => ["CONTRACT", "PAYMENT", "PRODUCTION", "IN_TRANSIT", "DELIVERED"].includes(s);

/** Terms where the seller carries the goods to the destination, so delivery is part of the deal price. */
export const SELLER_CARRIES = ["CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"];

/** The seller delivers but no delivery cost is agreed yet: the total is incomplete. */
export function freightMissing(d: { freight: unknown; incoterm: string; deliveryMethod?: string | null }) {
  if (d.freight != null) return false;
  if (d.deliveryMethod === "PICKUP" || d.deliveryMethod === "CARRIER") return false;
  return d.deliveryMethod === "SUPPLIER" || SELLER_CARRIES.includes(d.incoterm);
}

export function dealTotal(d: { goodsTotal: unknown; freight: unknown; duties: unknown; insurance?: unknown; bankFees?: unknown; otherCosts?: unknown }) {
  return Number(d.goodsTotal) + Number(d.freight ?? 0) + Number(d.duties ?? 0) + Number(d.insurance ?? 0) + Number(d.bankFees ?? 0) + Number(d.otherCosts ?? 0);
}
