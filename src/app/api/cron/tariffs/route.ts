import { db } from "@/lib/db";
import { loadDueTariffs } from "@/lib/wits";
import { loadDueMeasures } from "@/lib/tariff-live";

export const maxDuration = 300;

/** Daily, about 4 minutes: import tariffs older than 180 days from WITS, and the official EU, UK and US tariffs older than a week for the products' HS codes. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  const [wits, official] = await Promise.all([
    loadDueTariffs(db, Infinity, {}, 240_000).catch((e) => ({ error: String(e) })),
    loadDueMeasures(db, 240_000).catch((e) => ({ error: String(e) })),
  ]);
  return Response.json({ wits, official });
}
