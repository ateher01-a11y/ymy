import { db } from "@/lib/db";
import { loadDueFeeds } from "@/lib/open-tariffs";
import { checkSources } from "@/lib/open-sources";

export const maxDuration = 300;

/** Daily, about 4 minutes: official tariffs of the countries that are due (open-tariffs), then a part of the registry of open sources. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  const feeds = await loadDueFeeds(db, 120_000).catch((e) => ({ error: String(e) }));
  const sources = await checkSources(db, 50_000).catch((e) => ({ error: String(e) }));
  return Response.json({ feeds, sources });
}
