import { db } from "@/lib/db";
import { loadDueTariffs } from "@/lib/wits";

export const maxDuration = 300;

/** Daily: loads import tariffs for up to 8 customs territories that are missing or older than 180 days (WITS). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await loadDueTariffs(db, 8));
}
