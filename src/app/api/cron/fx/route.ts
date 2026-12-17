import { db } from "@/lib/db";
import { refreshFx } from "@/lib/fx-refresh";

/** Daily market-rate refresh (vercel.json crons); Vercel sends "Authorization: Bearer $CRON_SECRET". */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  const r = await refreshFx(db);
  return Response.json(r, { status: r.ok ? 200 : 502 });
}
