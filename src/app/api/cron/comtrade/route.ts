import { db } from "@/lib/db";
import { headingsToLoad, refreshComtrade } from "@/lib/comtrade";
import { STAT_HS } from "@/lib/export-stats";

/**
 * Monthly refresh of export statistics from the UN Comtrade API (vercel.json crons). Vercel sends
 * "Authorization: Bearer $CRON_SECRET"; without CRON_SECRET set the route refuses to run.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  const r = await refreshComtrade(db, await headingsToLoad(db, STAT_HS));
  return Response.json(r, { status: r.ok || r.error === "noKey" ? 200 : 502 });
}
