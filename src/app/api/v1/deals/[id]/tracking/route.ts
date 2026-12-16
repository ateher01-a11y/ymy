import { z } from "zod";
import { ApiError, authenticate, handle, invalid, readJson } from "@/lib/api/auth";
import { db } from "@/lib/db";
import { emit } from "@/lib/webhooks";

const TRACKING = ["booked", "picked_up", "departed", "in_transit", "transshipment", "customs", "arrived", "delivered", "delayed"] as const;

const trackingIn = z.object({
  status: z.enum(TRACKING),
  location: z.string().trim().max(120).optional(),
  eta: z.coerce.date().optional(),
  note: z.string().trim().max(500).optional(),
  container: z.string().trim().max(40).optional(),
});

/**
 * Cargo status from a carrier's TMS, a terminal or either side of the deal.
 * Allowed: the buyer, the seller and carriers with a confirmed booking linked to this deal.
 */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/deals/[id]/tracking">) => {
  const me = await authenticate(request, "write");
  const { id } = await ctx.params;
  const deal = await db.deal.findUnique({ where: { id }, include: { bookings: { include: { offer: true } } } });
  const carrier = deal?.bookings.some((b) => b.status === "CONFIRMED" && b.offer.carrierId === me.companyId);
  if (!deal || (deal.buyerId !== me.companyId && deal.sellerId !== me.companyId && !carrier)) throw new ApiError(404, "not_found");
  const parsed = trackingIn.safeParse(await readJson(request));
  if (!parsed.success) invalid(parsed.error.issues);
  const t = parsed.data;
  const details = [t.status, t.location, t.container, t.eta ? `ETA ${t.eta.toISOString().slice(0, 10)}` : null, t.note].filter(Boolean).join(" · ");
  const event = await db.dealEvent.create({ data: { dealId: deal.id, note: `tracking|${details}` } });
  await emit([deal.buyerId, deal.sellerId], "tracking.updated", { dealId: deal.id, ...t, eta: t.eta?.toISOString() ?? null, at: event.createdAt });
  return Response.json({ data: { id: event.id, dealId: deal.id, ...t, at: event.createdAt } }, { status: 201 });
});
