import { authenticate, handle } from "@/lib/api/auth";
import { db } from "@/lib/db";

export const GET = handle(async (request: Request) => {
  const me = await authenticate(request, "read");
  const c = await db.company.findUniqueOrThrow({ where: { id: me.companyId } });
  return Response.json({ data: {
    company: { id: c.id, name: c.name, type: c.type, country: c.country, verified: c.verified, rating: c.rating == null ? null : Number(c.rating), dealsDone: c.dealsDone },
    scopes: me.scopes,
  } });
});
