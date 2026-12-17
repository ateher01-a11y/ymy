import { DealStatus, type Prisma } from "@prisma/client";
import { authenticate, handle, page } from "@/lib/api/auth";
import { dealOut } from "@/lib/api/serialize";
import { db } from "@/lib/db";

/** Your deals as buyer or seller, newest first. ?status=PAYMENT etc. */
export const GET = handle(async (request: Request) => {
  const me = await authenticate(request, "read");
  const url = new URL(request.url);
  const { take, skip, limit, offset } = page(url);
  const status = url.searchParams.get("status");
  const where: Prisma.DealWhereInput = {
    OR: [{ buyerId: me.companyId }, { sellerId: me.companyId, approval: null }],
    ...(status && status in DealStatus ? { status: status as DealStatus } : {}),
  };
  const [items, total] = await Promise.all([
    db.deal.findMany({ where, include: { buyer: true, seller: true, payments: true }, orderBy: { updatedAt: "desc" }, take, skip }),
    db.deal.count({ where }),
  ]);
  return Response.json({ data: items.map(dealOut), total, limit, offset });
});
