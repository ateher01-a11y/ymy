import { db } from "@/lib/db";
import { refreshFx } from "@/lib/fx-refresh";
import { refreshCrypto } from "@/lib/crypto-rates";

/**
 * Market-rate refresh (vercel.json crons, daily); Vercel sends "Authorization: Bearer $CRON_SECRET".
 * Coin rates also refresh here; between runs pages refresh them every 15 minutes (lib/fx-server), and a
 * self-hosted server can call this route as often as it likes (e.g. every 15 minutes from cron).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  const [r, crypto] = await Promise.all([refreshFx(db), refreshCrypto(db)]);
  return Response.json({ ...r, crypto }, { status: r.ok || crypto.ok ? 200 : 502 });
}
