import "server-only";
import { Prisma, type PaymentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import type { WebhookEvent } from "./types";

/** What a payment may become next. Anything else is a late or repeated message and changes nothing. */
const NEXT: Record<PaymentStatus, PaymentStatus[]> = {
  PENDING: ["HELD", "CONFIRMED", "FAILED"],
  HELD: ["RELEASED", "REFUNDED"],
  CONFIRMED: ["REFUNDED"],
  RELEASED: [],
  FAILED: [],
  REFUNDED: [],
};
export const canBecome = (from: PaymentStatus, to: PaymentStatus) => NEXT[from].includes(to);

export type EventOutcome = "applied" | "ignored" | "mismatch" | "duplicate" | "unknown";

/**
 * Applies one provider message: once per event id, only along the allowed path, and only when the amount and the
 * currency are the ones we asked for. A mismatch is kept for the operator and never moves the payment.
 */
export async function applyPaymentEvent(provider: string, e: WebhookEvent): Promise<{ outcome: EventOutcome; paymentId?: string }> {
  try {
    return await db.$transaction(async (tx) => {
      const found = await tx.payment.findFirst({ where: { provider, providerRef: e.providerRef }, select: { id: true } });
      if (!found) return { outcome: "unknown" as const };
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${found.id} FOR UPDATE`;
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: found.id } });
      const same = e.amount.equals(payment.amount) && e.currency === payment.currency;
      const outcome = !same ? ("mismatch" as const) : canBecome(payment.status, e.status) ? ("applied" as const) : ("ignored" as const);
      await tx.paymentEvent.create({
        data: { provider, eventId: e.eventId, paymentId: payment.id, status: e.status, amount: e.amount, currency: e.currency, outcome },
      });
      if (outcome === "applied") {
        await tx.payment.update({ where: { id: payment.id }, data: { status: e.status } });
        await tx.dealEvent.create({ data: { dealId: payment.dealId, note: `provider|${provider}: ${e.status}` } });
      }
      return { outcome, paymentId: payment.id };
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { outcome: "duplicate" };
    throw err;
  }
}
