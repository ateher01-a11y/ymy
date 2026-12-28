import { authenticate, handle, page } from "@/lib/api/auth";
import { db } from "@/lib/db";
import { productOut } from "@/lib/api/serialize";
import { inCategory } from "@/lib/goods";

/** Public catalog search across all sellers: ?q=&category=&origin=&limit=&offset= */
export const GET = handle(async (request: Request) => {
  await authenticate(request, "read");
  const url = new URL(request.url);
  const { take, skip, limit, offset } = page(url);
  const q = url.searchParams.get("q")?.trim();
  const ids = q
    ? (await db.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE published AND (name::text ILIKE ${`%${q}%`} OR coalesce(brand,'') ILIKE ${`%${q}%`} OR coalesce(sku,'') ILIKE ${`%${q}%`})`).map((r) => r.id)
    : undefined;
  const where = {
    published: true,
    company: { blocked: false },
    ...(ids ? { id: { in: ids } } : {}),
    ...(url.searchParams.get("category") ? { category: inCategory(url.searchParams.get("category")!) } : {}),
    ...(url.searchParams.get("origin") ? { originCountry: url.searchParams.get("origin")! } : {}),
  };
  const [items, total] = await Promise.all([
    db.product.findMany({ where, include: { priceTiers: { orderBy: { minQty: "asc" } }, category: true, company: true }, orderBy: { updatedAt: "desc" }, take, skip }),
    db.product.count({ where }),
  ]);
  return Response.json({
    data: items.map((p) => ({ ...productOut(p), seller: { id: p.company.id, name: p.company.name, country: p.company.country, verified: p.company.verified, example: p.company.demo } })),
    total,
    limit,
    offset,
  });
});
