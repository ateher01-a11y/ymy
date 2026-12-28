import { runManagers } from "@/lib/manager";

/** AI account managers: new managers, due follow-ups (vercel.json daily; the VPS cron hourly). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await runManagers());
}
