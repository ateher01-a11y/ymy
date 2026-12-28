import { ApiError, authenticate, handle } from "@/lib/api/auth";
import { bidOut, rfqOut } from "@/lib/api/serialize";
import { db } from "@/lib/db";
import { getRates } from "@/lib/queries";
import { landed } from "@/lib/tender";

/** One tender. The buyer sees every bid with landed cost; a supplier sees only its own bid. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/rfqs/[id]">) => {
  const me = await authenticate(request, "read");
  const { id } = await ctx.params;
  const rfq = await db.rfq.findUnique({ where: { id }, include: { category: true, bids: { include: { supplier: true } } } });
  if (!rfq) throw new ApiError(404, "not_found");
  const isBuyer = rfq.buyerId === me.companyId;
  if (!isBuyer && rfq.status !== "OPEN" && !rfq.bids.some((b) => b.supplierId === me.companyId)) throw new ApiError(404, "not_found");
  const rates = await getRates();
  const visible = isBuyer ? rfq.bids : rfq.bids.filter((b) => b.supplierId === me.companyId);
  return Response.json({
    data: {
      ...rfqOut(rfq),
      role: isBuyer ? "buyer" : "supplier",
      bids: visible
        .map((b) => ({ ...bidOut(b), landedPerUnit: Math.round(landed(b, rfq.currency, rates).perUnit * 100) / 100 }))
        .sort((a, b) => a.landedPerUnit - b.landedPerUnit),
    },
  });
});
