import { entitySlug } from "@/lib/slug";
import { Prisma } from "@prisma/client";
import { ApiError, authenticate, handle, invalid, page, readJson } from "@/lib/api/auth";
import { gated, ToolError, withRequestId } from "@/lib/agent/actions";
import { rfqOut } from "@/lib/api/serialize";
import { rfqSchema } from "@/lib/bids";
import { db } from "@/lib/db";
import { inCategory } from "@/lib/goods";

/**
 * Tenders. ?mine=1 → your own requests (as buyer) in any status;
 * otherwise open tenders from other companies you can bid on. Filters: category, destCountry.
 */
export const GET = handle(async (request: Request) => {
  const me = await authenticate(request, "read");
  const url = new URL(request.url);
  const { take, skip, limit, offset } = page(url);
  const mine = url.searchParams.get("mine") === "1";
  const where: Prisma.RfqWhereInput = mine
    ? { buyerId: me.companyId }
    : {
        status: "OPEN",
        closesAt: { gt: new Date() },
        buyerId: { not: me.companyId },
        buyer: { blocked: false },
        ...(url.searchParams.get("category") ? { category: inCategory(url.searchParams.get("category")!) } : {}),
        ...(url.searchParams.get("destCountry") ? { destCountry: url.searchParams.get("destCountry")! } : {}),
      };
  const [items, total] = await Promise.all([
    db.rfq.findMany({ where, include: { category: true, _count: { select: { bids: true } } }, orderBy: { createdAt: "desc" }, take, skip }),
    db.rfq.count({ where }),
  ]);
  return Response.json({ data: items.map((r) => ({ ...rfqOut(r), bids: r._count.bids })), total, limit, offset });
});

/** Post a tender from your ERP/procurement system. Body like the web form; category is a slug. */
export const POST = handle(async (request: Request) => {
  const me = await authenticate(request, "order");
  const body = await readJson(request);
  // AI agent keys go through the money limits and the journal, like the MCP tool.
  if (me.agent) {
    try {
      return Response.json({ data: await gated({ caller: me, via: "api", client: request.headers.get("user-agent") }, "create_rfq", withRequestId(request, body)) }, { status: 201 });
    } catch (e) {
      if (e instanceof ToolError) throw new ApiError(e.code === "insufficient_scope" ? 403 : 422, e.code, e.message);
      throw e;
    }
  }
  const category = body?.category ? await db.category.findUnique({ where: { slug: String(body.category) } }) : null;
  const parsed = rfqSchema.safeParse({
    ...body,
    categoryId: category?.id,
    productId: undefined,
    incoterms: body?.incoterms ?? [],
    format: body?.format ?? "SEALED",
    closesInDays: body?.closesInDays ?? 14,
    verifiedOnly: body?.verifiedOnly ?? true,
  });
  if (!parsed.success) invalid(parsed.error.issues);
  const d = parsed.data;
  const rfq = await db.rfq.create({
    data: {
      buyerId: me.companyId,
      slug: entitySlug(d.title),
      title: d.title,
      description: d.description,
      categoryId: d.categoryId,
      quantity: new Prisma.Decimal(d.quantity),
      unit: d.unit,
      destination: d.destination,
      destCountry: d.destCountry,
      targetPrice: d.targetPrice ? new Prisma.Decimal(d.targetPrice) : null,
      currency: d.currency,
      format: d.format,
      incoterms: d.incoterms,
      closesAt: new Date(Date.now() + d.closesInDays * 86_400_000),
      verifiedOnly: d.verifiedOnly,
    },
    include: { category: true },
  });
  return Response.json({ data: rfqOut(rfq) }, { status: 201 });
});
