/**
 * Runs on every deployment build (see "vercel-build"): fills an empty database with demo data
 * and gives admin rights to users listed in ADMIN_EMAILS who confirmed that address by e-mail. Never wipes a database
 * that already has data. Customs tariffs are loaded apart (load-tariffs.ts): that takes minutes.
 */
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { applyDemoCapacity, applyDemoCatalog, applyDemoVolumes } from "../prisma/demo-catalog";
import { applyProductTexts } from "../prisma/product-texts";
import { applyStatbaseSnapshot } from "../prisma/trade-stats";
import { grantStaff } from "../src/lib/staff";
import { refreshFx } from "../src/lib/fx-refresh";
import { refreshCrypto, seedStablecoins } from "../src/lib/crypto-rates";
import { syncSources } from "../src/lib/open-sources";
import { applyPinkSnapshot, refreshPinkSheet } from "../src/lib/pink-sheet";
import { applyDemoWorldPrices } from "../prisma/world-prices";
import { applyEntitySlugs, applyReadableSlugs } from "../prisma/readable-slugs";
import { applyProducers } from "../prisma/producers";
import { applyProducerItems } from "../prisma/producer-items";
import { refreshDemoDates } from "../src/lib/demo-dates";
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
  console.log("Dates of the example lots, trips and promotions moved forward:", JSON.stringify(await refreshDemoDates(db)));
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
  // Goods from those companies' own sites, with approximate prices: only when prisma/data/producer-items.jsonl.gz changed.
  const items = await applyProducerItems(db);
  if (items) console.log(`Goods of the producer directory: ${items.items} of ${items.companies} companies, ${items.removed} removed`);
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
  console.log("Open sources:", JSON.stringify(await syncSources(db)));
  const granted = await grantStaff(db, (process.env.ADMIN_EMAILS ?? "").split(/[,\s]+/).filter(Boolean));
  if (granted.length) console.log(`Admin rights given to ${granted.length} user(s)`);
}

main().finally(() => db.$disconnect());
