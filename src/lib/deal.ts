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
export const canCancel = (s: DealStatus) => ["NEGOTIATION", "CONTRACT"].includes(s);
export const costsEditable = (s: DealStatus) => ["NEGOTIATION", "CONTRACT"].includes(s);

export function dealTotal(d: { goodsTotal: unknown; freight: unknown; duties: unknown }) {
  return Number(d.goodsTotal) + Number(d.freight ?? 0) + Number(d.duties ?? 0);
}
