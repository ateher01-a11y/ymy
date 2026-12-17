import { snapshotFreightIndex } from "@/lib/freight-index";

/** Weekly freight index snapshot (vercel.json crons); Vercel sends "Authorization: Bearer $CRON_SECRET". */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await snapshotFreightIndex());
}
