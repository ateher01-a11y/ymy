import { ApiError, authenticate, handle } from "@/lib/api/auth";
import { productOut } from "@/lib/api/serialize";
import { db } from "@/lib/db";

async function own(companyId: string, idOrSku: string) {
  const p = await db.product.findFirst({
    where: { companyId, OR: [{ id: idOrSku }, { sku: idOrSku }] },
    include: { priceTiers: { orderBy: { minQty: "asc" } }, category: true },
  });
  if (!p) throw new ApiError(404, "not_found");
  return p;
}

/** One own product by id or SKU. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/products/[id]">) => {
  const me = await authenticate(request, "read");
  return Response.json({ data: productOut(await own(me.companyId, (await ctx.params).id)) });
});

export const DELETE = handle(async (request: Request, ctx: RouteContext<"/api/v1/products/[id]">) => {
  const me = await authenticate(request, "write");
  const p = await own(me.companyId, (await ctx.params).id);
  await db.product.delete({ where: { id: p.id } });
  return new Response(null, { status: 204 });
});
