/**
 * World benchmark prices of exchange-traded commodities and the exchanges where they trade.
 * Prices: World Bank "Pink Sheet" (monthly averages of the reference markets: LME for metals,
 * ICE / CME for oil, grain and softs, Bursa Malaysia for palm oil, etc.), in US dollars.
 * A product is matched to a benchmark by its HS code (and, for 4-digit codes shared by
 * different goods, by its name), then its price per kilogram is compared with the benchmark's.
 */
import { convert, type Rates } from "@/lib/money";
import { unitKg } from "@/lib/lot";

export type BenchUnit = "bbl" | "t" | "kg" | "mmbtu" | "oz" | "m3";

export type Benchmark = {
  code: string;
  /** Column header in the World Bank file, without the "**" footnote mark. */
  wb: string;
  en: string;
  ru: string;
  unit: BenchUnit;
  /** Kilograms per benchmark unit (m3: none, compared per cubic metre). */
  kg?: number;
  /** Where the reference price comes from (exchange ids from EXCHANGES, or a market). */
  exchanges: string[];
  basis: string;
  group: "energy" | "metals" | "agri" | "fertilizers" | "wood";
};

const BBL_KG = 1000 / 7.33; // crude oil: about 7.33 barrels per tonne
const MMBTU_KG = 1000 / 52; // LNG: about 52 MMBtu per tonne
const OZ_KG = 0.0311035;

export const BENCHMARKS: Benchmark[] = [
  { code: "BRENT", wb: "Crude oil, Brent", en: "Crude oil, Brent", ru: "Нефть Brent", unit: "bbl", kg: BBL_KG, exchanges: ["ICE_EU", "MOEX"], basis: "FOB North Sea", group: "energy" },
  { code: "WTI", wb: "Crude oil, WTI", en: "Crude oil, WTI", ru: "Нефть WTI", unit: "bbl", kg: BBL_KG, exchanges: ["NYMEX"], basis: "Cushing, Oklahoma", group: "energy" },
  { code: "DUBAI", wb: "Crude oil, Dubai", en: "Crude oil, Dubai", ru: "Нефть Dubai", unit: "bbl", kg: BBL_KG, exchanges: ["DME"], basis: "FOB Dubai", group: "energy" },
  { code: "CRUDE", wb: "Crude oil, average", en: "Crude oil, average", ru: "Нефть, среднее Brent/Dubai/WTI", unit: "bbl", kg: BBL_KG, exchanges: ["ICE_EU", "NYMEX", "DME"], basis: "average of three", group: "energy" },
  { code: "COAL_AU", wb: "Coal, Australian", en: "Thermal coal, Australia", ru: "Энергетический уголь, Австралия", unit: "t", kg: 1000, exchanges: ["ICE_EU", "SPIMEX"], basis: "FOB Newcastle", group: "energy" },
  { code: "COAL_ZA", wb: "Coal, South African", en: "Thermal coal, South Africa", ru: "Энергетический уголь, ЮАР", unit: "t", kg: 1000, exchanges: ["ICE_EU"], basis: "FOB Richards Bay", group: "energy" },
  { code: "NG_EU", wb: "Natural gas, Europe", en: "Natural gas, Europe (TTF)", ru: "Природный газ, Европа (TTF)", unit: "mmbtu", kg: MMBTU_KG, exchanges: ["ICE_EU"], basis: "TTF hub", group: "energy" },
  { code: "NG_US", wb: "Natural gas, US", en: "Natural gas, US (Henry Hub)", ru: "Природный газ, США (Henry Hub)", unit: "mmbtu", kg: MMBTU_KG, exchanges: ["NYMEX"], basis: "Henry Hub", group: "energy" },
  { code: "LNG_JP", wb: "Liquefied natural gas, Japan", en: "LNG, Japan import", ru: "СПГ, импорт в Японию", unit: "mmbtu", kg: MMBTU_KG, exchanges: [], basis: "CIF Japan", group: "energy" },

  { code: "ALUMINUM", wb: "Aluminum", en: "Aluminium", ru: "Алюминий", unit: "t", kg: 1000, exchanges: ["LME", "SHFE", "MCX"], basis: "LME cash, 99.7%", group: "metals" },
  { code: "COPPER", wb: "Copper", en: "Copper", ru: "Медь", unit: "t", kg: 1000, exchanges: ["LME", "COMEX", "SHFE", "MCX"], basis: "LME grade A cathode", group: "metals" },
  { code: "NICKEL", wb: "Nickel", en: "Nickel", ru: "Никель", unit: "t", kg: 1000, exchanges: ["LME", "SHFE"], basis: "LME cash", group: "metals" },
  { code: "ZINC", wb: "Zinc", en: "Zinc", ru: "Цинк", unit: "t", kg: 1000, exchanges: ["LME", "SHFE", "MCX"], basis: "LME SHG", group: "metals" },
  { code: "LEAD", wb: "Lead", en: "Lead", ru: "Свинец", unit: "t", kg: 1000, exchanges: ["LME", "SHFE", "MCX"], basis: "LME cash", group: "metals" },
  { code: "TIN", wb: "Tin", en: "Tin", ru: "Олово", unit: "t", kg: 1000, exchanges: ["LME", "SHFE"], basis: "LME cash", group: "metals" },
  { code: "IRON_ORE", wb: "Iron ore, cfr spot", en: "Iron ore", ru: "Железная руда", unit: "t", kg: 1000, exchanges: ["SGX", "DCE"], basis: "CFR China, 62% Fe", group: "metals" },
  { code: "GOLD", wb: "Gold", en: "Gold", ru: "Золото", unit: "oz", kg: OZ_KG, exchanges: ["COMEX", "LBMA", "SGE", "MOEX"], basis: "London, 99.5%", group: "metals" },
  { code: "SILVER", wb: "Silver", en: "Silver", ru: "Серебро", unit: "oz", kg: OZ_KG, exchanges: ["COMEX", "LBMA", "MOEX"], basis: "London, 99.9%", group: "metals" },
  { code: "PLATINUM", wb: "Platinum", en: "Platinum", ru: "Платина", unit: "oz", kg: OZ_KG, exchanges: ["NYMEX", "LPPM", "JPX"], basis: "London, 99.9%", group: "metals" },

  { code: "WHEAT", wb: "Wheat, US HRW", en: "Wheat (US HRW)", ru: "Пшеница (US HRW)", unit: "t", kg: 1000, exchanges: ["CBOT", "EURONEXT", "MOEX"], basis: "FOB US Gulf", group: "agri" },
  { code: "WHEAT_SRW", wb: "Wheat, US SRW", en: "Wheat (US SRW)", ru: "Пшеница (US SRW)", unit: "t", kg: 1000, exchanges: ["CBOT"], basis: "FOB US Gulf", group: "agri" },
  { code: "MAIZE", wb: "Maize", en: "Maize (corn)", ru: "Кукуруза", unit: "t", kg: 1000, exchanges: ["CBOT", "EURONEXT", "DCE", "B3"], basis: "FOB US Gulf", group: "agri" },
  { code: "BARLEY", wb: "Barley", en: "Barley", ru: "Ячмень", unit: "t", kg: 1000, exchanges: ["EURONEXT"], basis: "FOB", group: "agri" },
  { code: "SORGHUM", wb: "Sorghum", en: "Sorghum", ru: "Сорго", unit: "t", kg: 1000, exchanges: [], basis: "FOB US Gulf", group: "agri" },
  { code: "RICE", wb: "Rice, Thai 5%", en: "Rice (Thai 5%)", ru: "Рис (тайский 5%)", unit: "t", kg: 1000, exchanges: ["CBOT"], basis: "FOB Bangkok", group: "agri" },
  { code: "SOYBEANS", wb: "Soybeans", en: "Soybeans", ru: "Соевые бобы", unit: "t", kg: 1000, exchanges: ["CBOT", "DCE", "B3"], basis: "CIF Rotterdam", group: "agri" },
  { code: "SOYBEAN_MEAL", wb: "Soybean meal", en: "Soybean meal", ru: "Соевый шрот", unit: "t", kg: 1000, exchanges: ["CBOT", "DCE"], basis: "CIF Rotterdam", group: "agri" },
  { code: "SOYBEAN_OIL", wb: "Soybean oil", en: "Soybean oil", ru: "Соевое масло", unit: "t", kg: 1000, exchanges: ["CBOT", "DCE"], basis: "FOB Dutch mills", group: "agri" },
  { code: "PALM_OIL", wb: "Palm oil", en: "Palm oil", ru: "Пальмовое масло", unit: "t", kg: 1000, exchanges: ["BURSA", "DCE"], basis: "CIF Rotterdam", group: "agri" },
  { code: "PALM_KERNEL_OIL", wb: "Palm kernel oil", en: "Palm kernel oil", ru: "Пальмоядровое масло", unit: "t", kg: 1000, exchanges: ["BURSA"], basis: "CIF Rotterdam", group: "agri" },
  { code: "SUNFLOWER_OIL", wb: "Sunflower oil", en: "Sunflower oil", ru: "Подсолнечное масло", unit: "t", kg: 1000, exchanges: ["SPIMEX"], basis: "FOB Black Sea", group: "agri" },
  { code: "RAPESEED_OIL", wb: "Rapeseed oil", en: "Rapeseed oil", ru: "Рапсовое масло", unit: "t", kg: 1000, exchanges: ["EURONEXT", "ZCE"], basis: "FOB Rotterdam", group: "agri" },
  { code: "COCONUT_OIL", wb: "Coconut oil", en: "Coconut oil", ru: "Кокосовое масло", unit: "t", kg: 1000, exchanges: [], basis: "CIF Rotterdam", group: "agri" },
  { code: "GROUNDNUT_OIL", wb: "Groundnut oil", en: "Groundnut oil", ru: "Арахисовое масло", unit: "t", kg: 1000, exchanges: [], basis: "CIF Rotterdam", group: "agri" },
  { code: "GROUNDNUTS", wb: "Groundnuts", en: "Groundnuts", ru: "Арахис", unit: "t", kg: 1000, exchanges: ["NCDEX"], basis: "CIF Rotterdam", group: "agri" },
  { code: "SUGAR", wb: "Sugar, world", en: "Sugar (world)", ru: "Сахар (мировой)", unit: "kg", kg: 1, exchanges: ["ICE_US", "ICE_EU", "ZCE"], basis: "ICE No. 11, FOB", group: "agri" },
  { code: "COFFEE_ARABICA", wb: "Coffee, Arabica", en: "Coffee, Arabica", ru: "Кофе арабика", unit: "kg", kg: 1, exchanges: ["ICE_US", "B3", "ECX"], basis: "ICE New York", group: "agri" },
  { code: "COFFEE_ROBUSTA", wb: "Coffee, Robusta", en: "Coffee, Robusta", ru: "Кофе робуста", unit: "kg", kg: 1, exchanges: ["ICE_EU"], basis: "ICE London", group: "agri" },
  { code: "COCOA", wb: "Cocoa", en: "Cocoa beans", ru: "Какао-бобы", unit: "kg", kg: 1, exchanges: ["ICE_US", "ICE_EU"], basis: "ICCO daily average", group: "agri" },
  { code: "TEA", wb: "Tea, avg 3 auctions", en: "Tea (3 auctions average)", ru: "Чай (среднее трёх аукционов)", unit: "kg", kg: 1, exchanges: [], basis: "Colombo, Kolkata, Mombasa auctions", group: "agri" },
  { code: "COTTON", wb: "Cotton, A Index", en: "Cotton (A Index)", ru: "Хлопок (индекс A)", unit: "kg", kg: 1, exchanges: ["ICE_US", "ZCE", "MCX"], basis: "CFR Far East", group: "agri" },
  { code: "RUBBER", wb: "Rubber, TSR20", en: "Natural rubber TSR20", ru: "Натуральный каучук TSR20", unit: "kg", kg: 1, exchanges: ["SGX", "JPX", "SHFE"], basis: "SGX", group: "agri" },
  { code: "RUBBER_RSS3", wb: "Rubber, RSS3", en: "Natural rubber RSS3", ru: "Натуральный каучук RSS3", unit: "kg", kg: 1, exchanges: ["SGX", "JPX"], basis: "SGX", group: "agri" },
  { code: "BEEF", wb: "Beef", en: "Beef", ru: "Говядина", unit: "kg", kg: 1, exchanges: ["CME"], basis: "Australia/NZ, US import", group: "agri" },
  { code: "CHICKEN", wb: "Chicken", en: "Chicken", ru: "Курица", unit: "kg", kg: 1, exchanges: [], basis: "US broiler", group: "agri" },
  { code: "LAMB", wb: "Lamb", en: "Lamb", ru: "Баранина", unit: "kg", kg: 1, exchanges: [], basis: "NZ, London", group: "agri" },
  { code: "SHRIMP", wb: "Shrimps, Mexican", en: "Shrimp", ru: "Креветки", unit: "kg", kg: 1, exchanges: [], basis: "US import", group: "agri" },
  { code: "FISH_MEAL", wb: "Fish meal", en: "Fish meal", ru: "Рыбная мука", unit: "t", kg: 1000, exchanges: [], basis: "CIF Hamburg", group: "agri" },
  { code: "BANANA", wb: "Banana, Europe", en: "Bananas", ru: "Бананы", unit: "kg", kg: 1, exchanges: [], basis: "EU import", group: "agri" },
  { code: "ORANGE", wb: "Orange", en: "Oranges", ru: "Апельсины", unit: "kg", kg: 1, exchanges: ["ICE_US"], basis: "EU import", group: "agri" },
  { code: "TOBACCO", wb: "Tobacco, US import u.v.", en: "Tobacco", ru: "Табак", unit: "t", kg: 1000, exchanges: [], basis: "US import unit value", group: "agri" },

  { code: "UREA", wb: "Urea", en: "Urea", ru: "Карбамид", unit: "t", kg: 1000, exchanges: ["CME", "SPIMEX"], basis: "FOB Middle East", group: "fertilizers" },
  { code: "DAP", wb: "DAP", en: "DAP", ru: "Диаммофос (DAP)", unit: "t", kg: 1000, exchanges: ["CME", "SPIMEX"], basis: "FOB US Gulf", group: "fertilizers" },
  { code: "TSP", wb: "TSP", en: "Triple superphosphate", ru: "Тройной суперфосфат", unit: "t", kg: 1000, exchanges: [], basis: "FOB", group: "fertilizers" },
  { code: "POTASH", wb: "Potassium chloride", en: "Potassium chloride", ru: "Хлористый калий", unit: "t", kg: 1000, exchanges: ["SPIMEX"], basis: "FOB Vancouver", group: "fertilizers" },
  { code: "PHOSPHATE_ROCK", wb: "Phosphate rock", en: "Phosphate rock", ru: "Фосфоритовая руда", unit: "t", kg: 1000, exchanges: [], basis: "FOB Morocco", group: "fertilizers" },

  { code: "LOGS", wb: "Logs, Malaysian", en: "Tropical logs", ru: "Круглый лес (тропический)", unit: "m3", exchanges: ["BUCE", "SPIMEX"], basis: "Malaysia, export", group: "wood" },
  { code: "SAWNWOOD", wb: "Sawnwood, Malaysian", en: "Sawn wood", ru: "Пиломатериалы", unit: "m3", exchanges: ["BUCE", "SPIMEX"], basis: "Malaysia, export", group: "wood" },
];

export const BENCH = new Map(BENCHMARKS.map((b) => [b.code, b]));
export const BENCH_BY_WB = new Map(BENCHMARKS.map((b) => [b.wb.toLowerCase(), b]));

/** HS code → benchmark. A 6-digit rule also matches a 4-digit product code when the product's name confirms it. */
type Rule = { hs: string; code: string; name?: RegExp };
const RULES: Rule[] = [
  { hs: "2709", code: "BRENT" },
  { hs: "2701", code: "COAL_AU" },
  { hs: "271111", code: "LNG_JP", name: /\bLNG\b|СПГ|liquefied natural|сжиженный природный/i },
  { hs: "271121", code: "NG_EU", name: /natural gas|природный газ/i },
  { hs: "7601", code: "ALUMINUM" },
  { hs: "7403", code: "COPPER" },
  { hs: "7502", code: "NICKEL" },
  { hs: "7901", code: "ZINC" },
  { hs: "7801", code: "LEAD" },
  { hs: "8001", code: "TIN" },
  { hs: "2601", code: "IRON_ORE" },
  { hs: "7108", code: "GOLD" },
  { hs: "7106", code: "SILVER" },
  { hs: "711011", code: "PLATINUM", name: /platinum|платин/i },
  { hs: "1001", code: "WHEAT" },
  { hs: "1005", code: "MAIZE" },
  { hs: "1003", code: "BARLEY" },
  { hs: "1007", code: "SORGHUM" },
  { hs: "1006", code: "RICE" },
  { hs: "1201", code: "SOYBEANS" },
  { hs: "2304", code: "SOYBEAN_MEAL" },
  { hs: "1507", code: "SOYBEAN_OIL" },
  { hs: "1511", code: "PALM_OIL" },
  { hs: "151321", code: "PALM_KERNEL_OIL", name: /palm kernel|пальмоядров/i },
  { hs: "151311", code: "COCONUT_OIL", name: /coconut|кокос/i },
  { hs: "1512", code: "SUNFLOWER_OIL", name: /sunflower|подсолнеч/i },
  { hs: "151211", code: "SUNFLOWER_OIL" },
  { hs: "151219", code: "SUNFLOWER_OIL" },
  { hs: "1514", code: "RAPESEED_OIL" },
  { hs: "1508", code: "GROUNDNUT_OIL" },
  { hs: "1202", code: "GROUNDNUTS" },
  { hs: "1701", code: "SUGAR" },
  { hs: "090111", code: "COFFEE_ARABICA", name: /green|arabica|зел[её]н|арабик/i },
  { hs: "1801", code: "COCOA" },
  { hs: "0902", code: "TEA" },
  { hs: "5201", code: "COTTON" },
  { hs: "400122", code: "RUBBER", name: /TSR|natural rubber|натуральный каучук/i },
  { hs: "400121", code: "RUBBER_RSS3", name: /RSS|smoked sheet/i },
  { hs: "0201", code: "BEEF" },
  { hs: "0202", code: "BEEF" },
  { hs: "0207", code: "CHICKEN", name: /chicken|broiler|кур|цыпл|бройлер/i },
  { hs: "0204", code: "LAMB" },
  { hs: "030617", code: "SHRIMP", name: /shrimp|prawn|кревет/i },
  { hs: "230120", code: "FISH_MEAL", name: /fish ?meal|рыбн(ая|ой) мук/i },
  { hs: "0803", code: "BANANA" },
  { hs: "080510", code: "ORANGE", name: /orange|апельсин/i },
  { hs: "2401", code: "TOBACCO" },
  { hs: "310210", code: "UREA", name: /urea|карбамид|мочевин/i },
  { hs: "310530", code: "DAP", name: /\bDAP\b|diammonium|диаммоний|диаммофос/i },
  { hs: "310311", code: "TSP", name: /\bTSP\b|triple superphosphate|тройной суперфосфат/i },
  { hs: "310420", code: "POTASH", name: /potassium chloride|\bMOP\b|хлористый калий|калий хлористый/i },
  { hs: "2510", code: "PHOSPHATE_ROCK" },
  { hs: "4403", code: "LOGS" },
  { hs: "4407", code: "SAWNWOOD" },
];

/** The benchmark of a product, or null when its goods don't trade on a commodity market. */
export function benchmarkFor(hs: string | null | undefined, name: unknown): Benchmark | null {
  const h = (hs ?? "").replace(/\D/g, "");
  if (h.length < 4) return null;
  const text = typeof name === "string" ? name : JSON.stringify(name ?? "");
  let best: Rule | null = null;
  for (const r of RULES) {
    const ok = h.startsWith(r.hs) || (r.hs.startsWith(h) && !!r.name?.test(text));
    if (ok && (!best || r.hs.length > best.hs.length)) best = r;
  }
  return best ? BENCH.get(best.code) ?? null : null;
}

export type Series = { month: string; usd: number }[];
export type BenchStats = { code: string; month: string; last: number; prev: number | null; yearAgo: number | null; avg12: number; min12: number; max12: number };

/** Latest price, the month before, a year before and the 12-month average of a monthly series. */
export function statsOf(code: string, series: Series): BenchStats | null {
  const s = [...series].sort((a, b) => a.month.localeCompare(b.month));
  const last = s.at(-1);
  if (!last) return null;
  const [y, m] = last.month.split("-").map(Number);
  const from = `${y - 1}-${String(m).padStart(2, "0")}`;
  const year = s.filter((x) => x.month > from);
  const vals = year.map((x) => x.usd);
  return {
    code,
    month: last.month,
    last: last.usd,
    prev: s.at(-2)?.usd ?? null,
    yearAgo: s.find((x) => x.month === from)?.usd ?? null,
    avg12: vals.reduce((a, b) => a + b, 0) / vals.length,
    min12: Math.min(...vals),
    max12: Math.max(...vals),
  };
}

export type Verdict = "below" | "level" | "above";
export type WorldCompare = {
  bench: Benchmark;
  stats: BenchStats;
  /** Benchmark price for one unit of the product, in US dollars. */
  perUnitUsd: number;
  /** Product price against the benchmark, percent (−12 = 12% cheaper). */
  diffPct: number;
  verdict: Verdict;
};

/** Within ±5% of the benchmark counts as the market level. */
export const LEVEL_PCT = 5;

type Comparable = { hsCode?: string | null; name: unknown; unit: string; unitWeightKg?: unknown; unitVolumeM3?: unknown; currency: string };

/**
 * Product price (its currency, per its unit) against the world benchmark. Null when the goods have no benchmark,
 * the unit can't be converted, or the gap is so large (more than 5x either way) that the goods are not comparable.
 */
export function compareWorld(p: Comparable, price: number, stats: Map<string, BenchStats>, rates: Rates): WorldCompare | null {
  const bench = benchmarkFor(p.hsCode, p.name);
  const st = bench && stats.get(bench.code);
  if (!bench || !st || !(price > 0)) return null;
  let perUnitUsd: number | null = null;
  if (bench.unit === "m3") {
    const m3 = p.unit === "m3" ? 1 : p.unitVolumeM3 != null && Number(p.unitVolumeM3) > 0 ? Number(p.unitVolumeM3) : null;
    if (m3) perUnitUsd = st.last * m3;
  } else {
    const kg = unitKg(p.unit, p.unitWeightKg);
    if (kg && bench.kg) perUnitUsd = (st.last / bench.kg) * kg;
  }
  if (!perUnitUsd) return null;
  const usd = convert(price, p.currency, "USD", rates);
  if (!(usd > 0)) return null;
  const ratio = usd / perUnitUsd;
  if (ratio > 5 || ratio < 0.2) return null;
  const diffPct = (ratio - 1) * 100;
  return { bench, stats: st, perUnitUsd, diffPct, verdict: diffPct < -LEVEL_PCT ? "below" : diffPct > LEVEL_PCT ? "above" : "level" };
}

export type Exchange = {
  id: string;
  name: string;
  country: string;
  city: string;
  url: string;
  region: "europe" | "americas" | "asia" | "cis" | "mena" | "africa";
  goods: string[];
  /** How prices can be had: free = published free on the site (often delayed), api = API by subscription, licensed = market data licence. */
  data: "free" | "api" | "licensed";
  /** Whether the platform already uses its prices (through the World Bank series) or a direct feed is planned. */
  status: "benchmark" | "planned";
};

export const EXCHANGES: Exchange[] = [
  { id: "LME", name: "London Metal Exchange", country: "GB", city: "London", url: "https://www.lme.com", region: "europe", goods: ["aluminium", "copper", "nickel", "zinc", "lead", "tin", "cobalt", "steel"], data: "licensed", status: "benchmark" },
  { id: "ICE_EU", name: "ICE Futures Europe", country: "GB", city: "London", url: "https://www.ice.com", region: "europe", goods: ["Brent", "gasoil", "TTF gas", "coal", "cocoa", "robusta", "white sugar", "feed wheat"], data: "licensed", status: "benchmark" },
  { id: "LBMA", name: "London Bullion Market (LBMA)", country: "GB", city: "London", url: "https://www.lbma.org.uk", region: "europe", goods: ["gold", "silver"], data: "licensed", status: "benchmark" },
  { id: "LPPM", name: "London Platinum and Palladium Market", country: "GB", city: "London", url: "https://www.lppm.com", region: "europe", goods: ["platinum", "palladium"], data: "licensed", status: "benchmark" },
  { id: "EURONEXT", name: "Euronext (MATIF)", country: "FR", city: "Paris", url: "https://live.euronext.com", region: "europe", goods: ["milling wheat", "rapeseed", "corn", "malting barley"], data: "free", status: "planned" },
  { id: "EEX", name: "European Energy Exchange", country: "DE", city: "Leipzig", url: "https://www.eex.com", region: "europe", goods: ["power", "gas", "emission allowances", "freight"], data: "licensed", status: "planned" },
  { id: "CBOT", name: "CME Group: CBOT", country: "US", city: "Chicago", url: "https://www.cmegroup.com", region: "americas", goods: ["wheat", "corn", "soybeans", "soybean meal", "soybean oil", "rough rice", "oats"], data: "licensed", status: "benchmark" },
  { id: "CME", name: "CME Group: CME", country: "US", city: "Chicago", url: "https://www.cmegroup.com", region: "americas", goods: ["live cattle", "lean hogs", "urea", "DAP", "lumber"], data: "licensed", status: "planned" },
  { id: "NYMEX", name: "CME Group: NYMEX", country: "US", city: "New York", url: "https://www.cmegroup.com", region: "americas", goods: ["WTI", "Henry Hub gas", "heating oil", "RBOB gasoline", "platinum", "palladium"], data: "licensed", status: "benchmark" },
  { id: "COMEX", name: "CME Group: COMEX", country: "US", city: "New York", url: "https://www.cmegroup.com", region: "americas", goods: ["gold", "silver", "copper", "aluminium", "HRC steel"], data: "licensed", status: "benchmark" },
  { id: "ICE_US", name: "ICE Futures U.S.", country: "US", city: "New York", url: "https://www.ice.com", region: "americas", goods: ["arabica coffee", "raw sugar No. 11", "cotton No. 2", "cocoa", "orange juice"], data: "licensed", status: "benchmark" },
  { id: "B3", name: "B3", country: "BR", city: "São Paulo", url: "https://www.b3.com.br", region: "americas", goods: ["arabica coffee", "live cattle", "corn", "soybeans", "ethanol"], data: "free", status: "planned" },
  { id: "SHFE", name: "Shanghai Futures Exchange", country: "CN", city: "Shanghai", url: "https://www.shfe.com.cn", region: "asia", goods: ["copper", "aluminium", "zinc", "nickel", "rebar", "hot-rolled coil", "stainless steel", "bitumen", "natural rubber"], data: "free", status: "planned" },
  { id: "INE", name: "Shanghai International Energy Exchange", country: "CN", city: "Shanghai", url: "https://www.ine.cn", region: "asia", goods: ["crude oil", "low-sulphur fuel oil", "container freight index"], data: "free", status: "planned" },
  { id: "DCE", name: "Dalian Commodity Exchange", country: "CN", city: "Dalian", url: "https://www.dce.com.cn", region: "asia", goods: ["iron ore", "coking coal", "coke", "soybeans", "soybean meal", "palm oil", "corn", "polyethylene", "polypropylene", "PVC"], data: "free", status: "planned" },
  { id: "ZCE", name: "Zhengzhou Commodity Exchange", country: "CN", city: "Zhengzhou", url: "https://www.czce.com.cn", region: "asia", goods: ["cotton", "sugar", "rapeseed oil", "apples", "PTA", "methanol", "glass", "urea", "soda ash"], data: "free", status: "planned" },
  { id: "SGE", name: "Shanghai Gold Exchange", country: "CN", city: "Shanghai", url: "https://en.sge.com.cn", region: "asia", goods: ["gold", "silver", "platinum"], data: "free", status: "planned" },
  { id: "SGX", name: "Singapore Exchange (SGX)", country: "SG", city: "Singapore", url: "https://www.sgx.com", region: "asia", goods: ["iron ore", "natural rubber", "freight", "coking coal"], data: "licensed", status: "benchmark" },
  { id: "BURSA", name: "Bursa Malaysia Derivatives", country: "MY", city: "Kuala Lumpur", url: "https://www.bursamalaysia.com", region: "asia", goods: ["crude palm oil", "palm kernel oil"], data: "licensed", status: "benchmark" },
  { id: "JPX", name: "Osaka Exchange (JPX)", country: "JP", city: "Osaka", url: "https://www.jpx.co.jp", region: "asia", goods: ["gold", "platinum", "rubber", "corn", "soybeans"], data: "free", status: "planned" },
  { id: "MCX", name: "Multi Commodity Exchange of India", country: "IN", city: "Mumbai", url: "https://www.mcxindia.com", region: "asia", goods: ["gold", "silver", "copper", "aluminium", "zinc", "crude oil", "natural gas", "cotton"], data: "free", status: "planned" },
  { id: "NCDEX", name: "NCDEX", country: "IN", city: "Mumbai", url: "https://www.ncdex.com", region: "asia", goods: ["chana", "guar", "cottonseed", "turmeric", "coriander", "castor seed"], data: "free", status: "planned" },
  { id: "MOEX", name: "Московская биржа (MOEX)", country: "RU", city: "Moscow", url: "https://www.moex.com", region: "cis", goods: ["gold", "silver", "Brent futures", "natural gas futures", "wheat", "sugar"], data: "free", status: "planned" },
  { id: "SPIMEX", name: "СПбМТСБ (SPIMEX)", country: "RU", city: "Saint Petersburg", url: "https://spimex.com", region: "cis", goods: ["oil products", "crude oil", "natural gas", "coal", "timber", "fertilizers", "grain", "sunflower oil"], data: "free", status: "planned" },
  { id: "BUCE", name: "Белорусская универсальная товарная биржа (БУТБ)", country: "BY", city: "Minsk", url: "https://www.butb.by", region: "cis", goods: ["timber", "metal products", "agricultural goods", "industrial goods"], data: "free", status: "planned" },
  { id: "ETS", name: "Евразийская торговая система (ETS)", country: "KZ", city: "Almaty", url: "https://www.ets.kz", region: "cis", goods: ["grain", "oil products", "metals", "coal"], data: "free", status: "planned" },
  { id: "UZEX", name: "Узбекская республиканская товарно-сырьевая биржа (UZEX)", country: "UZ", city: "Tashkent", url: "https://www.uzex.uz", region: "cis", goods: ["cotton", "metals", "oil products", "cement", "agricultural goods"], data: "free", status: "planned" },
  { id: "DME", name: "Dubai Mercantile Exchange (GME)", country: "AE", city: "Dubai", url: "https://www.gulfmerc.com", region: "mena", goods: ["Oman crude oil"], data: "licensed", status: "benchmark" },
  { id: "IME", name: "Iran Mercantile Exchange", country: "IR", city: "Tehran", url: "https://www.ime.co.ir", region: "mena", goods: ["steel", "petrochemicals", "oil products", "agricultural goods"], data: "free", status: "planned" },
  { id: "BIST", name: "Borsa İstanbul / TURİB", country: "TR", city: "Istanbul", url: "https://www.borsaistanbul.com", region: "mena", goods: ["gold", "wheat", "corn", "hazelnuts", "cotton"], data: "free", status: "planned" },
  { id: "JSE", name: "JSE Commodity Derivatives (SAFEX)", country: "ZA", city: "Johannesburg", url: "https://www.jse.co.za", region: "africa", goods: ["white maize", "yellow maize", "wheat", "soybeans", "sunflower seed"], data: "free", status: "planned" },
  { id: "ECX", name: "Ethiopia Commodity Exchange", country: "ET", city: "Addis Ababa", url: "https://www.ecx.com.et", region: "africa", goods: ["coffee", "sesame", "beans"], data: "free", status: "planned" },
];

export const EXCHANGE = new Map(EXCHANGES.map((e) => [e.id, e]));
