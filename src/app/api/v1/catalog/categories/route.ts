import { authenticate, handle } from "@/lib/api/auth";
import { db } from "@/lib/db";

export const GET = handle(async (request: Request) => {
  await authenticate(request, "read");
  const cats = await db.category.findMany({ orderBy: { sort: "asc" } });
  return Response.json({ data: cats.map((c) => ({ slug: c.slug, name: c.name, parent: c.parentId })) });
});
