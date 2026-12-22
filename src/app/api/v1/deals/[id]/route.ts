import { ApiError, authenticate, handle } from "@/lib/api/auth";
import { dealOut } from "@/lib/api/serialize";
import { db } from "@/lib/db";

/** One deal with its payments, timeline and linked transport bookings. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/deals/[id]">) => {
  const me = await authenticate(request, "read");
  const { id } = await ctx.params;
  const deal = await db.deal.findUnique({
    where: { id },
    include: { buyer: true, seller: true, payments: true, events: { orderBy: { createdAt: "asc" } }, bookings: { include: { offer: true } } },
  });
  if (!deal || (deal.buyerId !== me.companyId && (deal.sellerId !== me.companyId || deal.approval))) throw new ApiError(404, "not_found");
  return Response.json({
    data: {
      ...dealOut(deal),
      role: deal.buyerId === me.companyId ? "buyer" : "seller",
      events: deal.events.map((e) => {
        const [key, ...rest] = (e.note ?? "").split("|");
        return { status: e.status, type: e.note ? key : "status", details: rest.join("|") || null, at: e.createdAt };
      }),
      bookings: deal.bookings.map((b) => ({
        id: b.id,
        status: b.status,
        quantity: Number(b.quantity),
        unit: b.offer.capacityUnit,
        route: `${b.offer.origin} → ${b.offer.destination}`,
        mode: b.offer.mode,
      })),
    },
  });
});
