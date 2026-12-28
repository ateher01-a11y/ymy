import { db } from "@/lib/db";
import { loadDueFeeds } from "@/lib/open-tariffs";
import { checkSources } from "@/lib/open-sources";
import { feedHooks, runQueue, sourceChanged } from "@/lib/ai";

export const maxDuration = 300;

/** Daily, about 5 minutes: official tariffs of the countries that are due (open-tariffs), then a part of the registry of open sources, then the tasks of the data assistant (lib/ai). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  const feeds = await loadDueFeeds(db, 110_000, undefined, await feedHooks()).catch((e) => ({ error: String(e) }));
  const sources = await checkSources(db, 50_000, { onChange: sourceChanged }).catch((e) => ({ error: String(e) }));
  const ai = await runQueue(60_000).catch((e) => ({ error: String(e) }));
  return Response.json({ feeds, sources, ai });
}
