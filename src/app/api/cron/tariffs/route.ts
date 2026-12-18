import { db } from "@/lib/db";
import { loadDueTariffs } from "@/lib/wits";

export const maxDuration = 300;

/** Daily: loads import tariffs of every customs territory that is missing or older than 180 days (WITS), as many as fit in about 4 minutes. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await loadDueTariffs(db, Infinity, {}, 240_000));
}
