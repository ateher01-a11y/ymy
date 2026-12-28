import { z } from "zod";
import { ApiError, authenticate, handle, readJson } from "@/lib/api/auth";
import { applyStock } from "@/lib/stock";

/**
 * Batch update of stock and base price by SKU, e.g. every 15 minutes from 1C / ERP / WMS.
 * Body: { items: [{ sku, stock?, price?, currency?, name?, category?, origin?, unit?, moq? }] }
 */
export const POST = handle(async (request: Request) => {
  const me = await authenticate(request, "write");
  const body = z.object({ items: z.array(z.unknown()).min(1).max(5000) }).safeParse(await readJson(request));
  if (!body.success) throw new ApiError(422, "validation_failed", "Send { items: [...] } with 1 to 5000 rows");
  const run = await applyStock(me.companyId, body.data.items, "api");
  return Response.json({ data: { importId: run.id, total: run.total, updated: run.updated, created: run.created, errors: run.errors } });
});
