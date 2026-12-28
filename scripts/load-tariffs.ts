/**
 * Loads the customs tariffs that are missing or due: WITS, whole official tariffs, EU/UK/US rates for the products' codes.
 * It downloads for 5 to 30 minutes, so it is a process of its own: update.sh starts it in the background after the switch to
 * the new version, vercel-build.sh before the build. The daily jobs (cron tariffs, sources) finish the rest.
 */
import { PrismaClient } from "@prisma/client";
import { feedHooks } from "../src/lib/ai";
import { loadDueFeeds } from "../src/lib/open-tariffs";
import { loadDueMeasures } from "../src/lib/tariff-live";
import { loadDueTariffs } from "../src/lib/wits";

const db = new PrismaClient();

async function main() {
  const step = async (name: string, load: () => Promise<unknown>) => {
    const from = Date.now();
    const result = await load().catch((e) => ({ error: String(e) }));
    console.log(`${new Date().toISOString()} ${name} (${Math.round((Date.now() - from) / 1000)} s):`, JSON.stringify(result));
  };
  await step("WITS", () => loadDueTariffs(db, Infinity, {}, 20 * 60_000));
  await step("Official tariffs", async () => loadDueFeeds(db, 6 * 60_000, undefined, await feedHooks()));
  await step("EU, UK, US by product codes", () => loadDueMeasures(db, 5 * 60_000));
}

main().finally(() => db.$disconnect()).then(() => process.exit(0));
