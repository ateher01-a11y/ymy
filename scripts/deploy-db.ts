/**
 * Runs on every deployment build (see "vercel-build"): fills an empty database with demo data
 * and gives admin rights to users listed in ADMIN_EMAILS who confirmed that address by e-mail. Never wipes a database
 * that already has data.
 */
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { applyDemoCapacity, applyDemoCatalog, applyDemoVolumes } from "../prisma/demo-catalog";
import { applyProductTexts } from "../prisma/product-texts";
import { applyStatbaseSnapshot } from "../prisma/trade-stats";
import { grantStaff } from "../src/lib/staff";
import { refreshFx } from "../src/lib/fx-refresh";
import { refreshCrypto, seedStablecoins } from "../src/lib/crypto-rates";
import { loadDueTariffs } from "../src/lib/wits";
import { loadDueMeasures } from "../src/lib/tariff-live";
import { loadDueFeeds } from "../src/lib/open-tariffs";
import { syncSources } from "../src/lib/open-sources";
import { applyPinkSnapshot, refreshPinkSheet } from "../src/lib/pink-sheet";
import { applyDemoWorldPrices } from "../prisma/world-prices";
import { applyEntitySlugs, applyReadableSlugs } from "../prisma/readable-slugs";
import { applyProducers } from "../prisma/producers";
import { applyGoodsTree } from "../prisma/goods-tree";
import { applyDemoContent, applyDemoExtras, applyDemoLots, applyDemoTerms, dictionaryFaq } from "../prisma/demo-extras";

const db = new PrismaClient();

async function main() {
  const categories = await db.category.count();
  if (categories === 0) {
    console.log("Empty database: loading demo data");
    execSync("npx tsx prisma/seed.ts", { stdio: "inherit" });
  } else {
    console.log("Database already has data: demo seed skipped");
  }
  if (await applyDemoExtras(db)) console.log("Demo promotions and brands added");
  if (await applyDemoTerms(db)) console.log("Demo supplier terms added");
  if (await applyDemoLots(db)) console.log("Demo auction lots added");
  if (await applyDemoContent(db, await dictionaryFaq())) console.log("Demo blog posts and Q&A added");
  const catalog = await applyDemoCatalog(db);
  if (catalog) console.log(`Demo catalog added: ${catalog.companies} companies, ${catalog.products} products`);
  const volumes = await applyDemoVolumes(db);
  if (volumes) console.log(`Unit volumes filled for ${volumes} demo products`);
  const capacity = await applyDemoCapacity(db);
  if (capacity) console.log(`HS codes and capacity filled for ${capacity} products`);
  // The full tree of goods (sections → groups → goods): only when prisma/data/goods changed.
  const goods = await applyGoodsTree(db);
  if (goods) console.log(`Goods tree: ${goods.categories} categories, ${goods.moved} products filed under their goods`);
  const slugs = await applyReadableSlugs(db);
  if (slugs) console.log(`Readable URLs (transliterated Russian names) for ${slugs} products, old URLs redirect with 301`);
  const entities = await applyEntitySlugs(db);
  if (entities) console.log(`Readable URLs for ${entities} suppliers and tenders`);
  // Producer directory (unclaimed company pages from public data): only when prisma/data/producers.jsonl.gz changed.
  const producers = await applyProducers(db);
  if (producers) console.log(`Producer directory: ${producers.added} added, ${producers.updated} refreshed`);
  const texts = await applyProductTexts(db);
  if (texts) console.log(`Product descriptions written or updated: ${texts}`);
  const stats = await applyStatbaseSnapshot(db);
  if (stats) console.log(`Export statistics snapshot loaded: ${stats} groups`);
  const fx = await refreshFx(db).catch((e) => ({ ok: false, error: String(e) }));
  console.log("Market currency rates:", JSON.stringify(fx));
  const crypto = await refreshCrypto(db).catch((e) => ({ ok: false, error: String(e) }));
  console.log("Crypto exchange rates:", JSON.stringify(crypto));
  if (await seedStablecoins(db)) console.log("Stablecoins USDT/USDC set to 1 USD until an exchange answers");
  // World commodity prices (World Bank Pink Sheet); the bundled snapshot when the site can't be reached.
  const world = await refreshPinkSheet(db).catch((e) => ({ ok: false, error: String(e) }));
  console.log("World commodity prices:", JSON.stringify(world));
  const snap = await applyPinkSnapshot(db);
  if (snap) console.log(`World price snapshot loaded: ${snap} commodities`);
  const aligned = await applyDemoWorldPrices(db);
  if (aligned) console.log(`Demo prices of ${aligned} exchange-traded products moved to world level`);
  // Import tariffs (WITS): every missing territory, within 20 minutes of the build; the daily cron refreshes and finishes the rest.
  const tariffs = await loadDueTariffs(db, Infinity, {}, 20 * 60_000).catch((e) => [{ error: String(e) }]);
  console.log("Import tariffs:", JSON.stringify(tariffs));
  // Registry of open sources, then whole official tariffs of eight customs territories from their own publications.
  console.log("Open sources:", JSON.stringify(await syncSources(db)));
  const feeds = await loadDueFeeds(db, 6 * 60_000).catch((e) => [{ error: String(e) }]);
  console.log("Open tariffs:", JSON.stringify(feeds));
  // Official EU and UK tariffs for the products' HS codes (anti-dumping, additional duties, preferences); the daily cron finishes the rest.
  const measures = await loadDueMeasures(db, 5 * 60_000).catch((e) => ({ error: String(e) }));
  console.log("Official tariffs:", JSON.stringify(measures));
  const granted = await grantStaff(db, (process.env.ADMIN_EMAILS ?? "").split(/[,\s]+/).filter(Boolean));
  if (granted.length) console.log(`Admin rights given to ${granted.length} user(s)`);
}

main().finally(() => db.$disconnect());
