import { db } from "@/lib/db";
import { providers } from "@/lib/payments/providers";
import { paymentEvent } from "@/lib/webhooks";

/** Provider callbacks: signature-checked status updates for a payment. */
export async function POST(request: Request, ctx: RouteContext<"/api/payments/[provider]">) {
  const { provider: id } = await ctx.params;
  const provider = providers[id];
  if (!provider?.webhook) return Response.json({ error: "unknown provider" }, { status: 404 });
  const raw = await request.text();
  const event = await provider.webhook(raw, request.headers);
  if (!event) return Response.json({ error: "bad signature or payload" }, { status: 400 });
  const payment = await db.payment.findFirst({ where: { provider: id, providerRef: event.providerRef } });
  if (!payment) return Response.json({ error: "unknown payment" }, { status: 404 });
  await db.$transaction([
    db.payment.update({ where: { id: payment.id }, data: { status: event.status } }),
    db.dealEvent.create({ data: { dealId: payment.dealId, note: `provider|${id}: ${event.status}` } }),
  ]);
  await paymentEvent(payment.id);
  return Response.json({ ok: true });
}
