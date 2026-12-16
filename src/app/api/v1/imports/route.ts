import { ApiError, authenticate, handle, page } from "@/lib/api/auth";
import { db } from "@/lib/db";
import { applyStock, fetchFeed, parseFeed } from "@/lib/stock";

/** Log of stock imports (API, CSV, YML). */
export const GET = handle(async (request: Request) => {
  const me = await authenticate(request, "read");
  const { take, skip } = page(new URL(request.url));
  const runs = await db.importRun.findMany({ where: { companyId: me.companyId }, orderBy: { createdAt: "desc" }, take, skip });
  return Response.json({ data: runs });
});

/**
 * Import a price/stock feed. Either send the file itself (Content-Type text/csv or application/xml
 * for YML) or JSON { url, format? } to have the portal download it.
 */
export const POST = handle(async (request: Request) => {
  const me = await authenticate(request, "write");
  const type = request.headers.get("content-type") ?? "";
  let text: string;
  let format: string | undefined;
  let source: string;
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as { url?: string; format?: string } | null;
    if (!body?.url) throw new ApiError(422, "validation_failed", "url: required");
    try {
      text = await fetchFeed(body.url);
    } catch (e) {
      throw new ApiError(422, "feed_unavailable", (e as Error).message);
    }
    format = body.format;
    source = `url:${new URL(body.url).host}`;
  } else {
    text = await request.text();
    if (text.length > 10_000_000) throw new ApiError(413, "too_large", "Feed larger than 10 MB");
    format = type.includes("xml") ? "yml" : type.includes("csv") ? "csv" : undefined;
    source = format ?? "file";
  }
  const rows = parseFeed(text, format);
  if (!rows.length) throw new ApiError(422, "empty_feed", "No rows found: CSV needs a header with sku, YML needs <offer> items");
  const run = await applyStock(me.companyId, rows, source);
  return Response.json({ data: { importId: run.id, total: run.total, updated: run.updated, created: run.created, errors: run.errors } }, { status: 201 });
});
