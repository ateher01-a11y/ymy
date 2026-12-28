import { db } from "@/lib/db";
import { refreshPinkSheet } from "@/lib/pink-sheet";

export const maxDuration = 120;

/** Monthly (the World Bank publishes early in the month): world commodity prices from the Pink Sheet. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await refreshPinkSheet(db));
}
