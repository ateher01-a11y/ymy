import { ApiError, authenticate, handle, invalid, readJson } from "@/lib/api/auth";
import { bidOut } from "@/lib/api/serialize";
import { bidSchema, placeBid } from "@/lib/bids";
import { db } from "@/lib/db";
import { SELLER_TYPES } from "@/lib/roles";
import { isOpenForBids } from "@/lib/tender";

const BID_ERRORS: Record<string, string> = {
  auctionStep: "Open auction: beat the best price by the lot's price step (0.5% when none is set)",
  aboveStart: "Reverse auction: the first bid may not exceed the start price",
  belowStart: "Selling auction: the first bid may not be below the start price",
  auctionFull: "Open auction: bid for the whole lot and every position",
  badItems: "Unknown or repeated lot position",
  closed: "The tender is closed for bids",
  tooMuch: "Offered quantity is above the lot quantity",
};

/** Send or update your offer on a tender (one live bid per supplier). Same rules as the web form. */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/rfqs/[id]/bids">) => {
  const me = await authenticate(request, "order");
  if (me.agent) throw new ApiError(403, "agent_not_allowed", "Bids are binding offers: an AI agent key cannot send them, a person does it on the tender page.");
  const { id } = await ctx.params;
  const company = await db.company.findUniqueOrThrow({ where: { id: me.companyId } });
  const rfq = await db.rfq.findUnique({ where: { id }, include: { bids: true, items: true } });
  if (!rfq) throw new ApiError(404, "not_found");
  if (rfq.direction === "BUY" && !SELLER_TYPES.includes(company.type)) throw new ApiError(403, "not_a_seller");
  if (!isOpenForBids(rfq)) throw new ApiError(409, "tender_closed");
  if (rfq.buyerId === company.id) throw new ApiError(409, "own_tender");
  if (rfq.verifiedOnly && !company.verified) throw new ApiError(403, "verification_required", "This tender accepts verified suppliers only");
  const body = await readJson(request);
  const parsed = bidSchema.safeParse({ ...body, deliveryOptions: body?.deliveryOptions ?? [] });
  if (!parsed.success) invalid(parsed.error.issues);
  const res = await placeBid(company.id, rfq, parsed.data);
  if (res.error) throw new ApiError(409, res.error, BID_ERRORS[res.error]);
  const bid = await db.bid.findUniqueOrThrow({ where: { id: res.bid!.id }, include: { supplier: true } });
  return Response.json({ data: bidOut(bid) }, { status: 201 });
});
