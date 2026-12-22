import { providers } from "@/lib/payments/providers";
import { applyPaymentEvent } from "@/lib/payments/events";
import { paymentEvent } from "@/lib/webhooks";

/** Provider callbacks: signature-checked status updates for a payment. Closed until the provider is connected. */
export async function POST(request: Request, ctx: RouteContext<"/api/payments/[provider]">) {
  const { provider: id } = await ctx.params;
  const provider = Object.hasOwn(providers, id) ? providers[id] : undefined;
  if (!provider?.webhook || !provider.connected) return Response.json({ error: "unknown provider" }, { status: 404 });
  const raw = await request.text();
  const event = await provider.webhook(raw, request.headers);
  if (!event) return Response.json({ error: "bad signature or payload" }, { status: 400 });
  const r = await applyPaymentEvent(id, event);
  if (r.outcome === "unknown") return Response.json({ error: "unknown payment" }, { status: 404 });
  if (r.outcome === "mismatch") {
    console.error("payment event refused: amount or currency differs", id, event.eventId, r.paymentId);
    return Response.json({ error: "amount or currency mismatch" }, { status: 409 });
  }
  if (r.outcome === "applied" && r.paymentId) await paymentEvent(r.paymentId);
  return Response.json({ ok: true, outcome: r.outcome });
}
