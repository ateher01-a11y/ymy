/**
 * Costs of a deal beyond the main lines of the sheet (landed-cost.ts): surcharges of carriers, port and customs extras,
 * levies, permits, unloading, risks. Two kinds:
 * - counted: happen in practically every deal they apply to (container weighing, US security filing, CBAM, unloading…);
 * - possible: happen in some deals; shown folded with an estimate (optional) or without an amount, not in the total.
 * Numbers are the operator's starting estimates (Admin → Finance) unless a source is named next to them.
 */
import { convert } from "@/lib/money";
import { EU } from "@/lib/eu";
import type { CargoClass, CostLine, CostParams, SanctionsLevel, Scope, SheetInput } from "@/lib/landed-cost";
import type { PartnerKind } from "@/lib/partner-rates";

export const EXTRA_DEFAULTS = {
  packingPct: 1, // export packing, % of goods
  ispmPerTeuUsd: 40, // ISPM-15 treatment of wooden packing
  loadingPerTonUsd: 4, // loading at the seller's warehouse (EXW)
  vgmPerTeuUsd: 20, // verified gross mass of a container
  samplesUsd: 300, // samples and laboratory tests
  legalizationUsd: 150, // chamber and consular stamps
  bafPct: 12, // fuel surcharge when not in the rate, % of freight
  pssPerTeuUsd: 200, // peak season / congestion
  cafPct: 3, // currency adjustment, % of freight
  etsPerTeuUsd: 85, // EU emissions surcharge (Maersk Q4 2026, Far East – North Europe: 85 USD per 20')
  warPerTeuUsd: 150, // war-risk surcharge on freight
  warCargoPct: 0.1, // war and strikes cover on cargo
  dropOffPerTeuUsd: 300, // container not returned to the line's depot
  forwarderPct: 5, // forwarder's fee, % of freight
  borderUsd: 150, // road permits, ferries, border queue
  truckIdleDayUsd: 200, // truck or wagon standing, per day
  lclPerTonUsd: 45, // consolidation and deconsolidation of a part load
  svhDayUsd: 60, // temporary customs storage, per day
  examUsd: 350, // customs examination, scanning, moving the container
  sealUsd: 50, // seals, lashing, cleaning
  usIsfUsd: 50, // US security filing (ISF 10+2)
  usBondPct: 0.5, // US single-entry bond, % of goods with duties
  usBondMinUsd: 50,
  preNoticeUsd: 30, // advance cargo notice (ICS2, ACI, EAEU preliminary information)
  transitUsd: 150, // transit declaration and guarantee (T1, TIR)
  certAnnualPct: 40, // yearly surveillance of a serial certificate, % of its price
  markingPerUnitRub: 0.6, // Chestny Znak code
  cbamEur: 82.32, // CBAM certificate, EUR per tonne of CO2 (European Commission, Q3 2026)
  spotDays: 30, // SPOT security payment (Russia): days the money is tied up
  liabilityUsd: 700, // US product liability insurance, a year, from
  creditInsPct: 0.5, // export credit insurance, % of the deferred amount
  payAgentPct: 2, // payment agent, % of the payment
  hedgePct: 1, // forward cover of the currency
  unloadPerTonUsd: 5, // unloading at the buyer's warehouse
  warehousePerTonUsd: 12, // handling, picking, relabelling
  storagePerTonDayAfterUsd: 0.5, // buyer's warehouse, 30 days
  lossPct: 0.3, // natural loss, breakage, shortage of bulk cargo
  translationUsd: 100, // translation, legal check
};

const n4 = (list: string[]) => (h: string) => list.some((p) => h.startsWith(p));
const between = (h: string, a: number, b: number) => { const c = Number(h.slice(0, 2)); return c >= a && c <= b; };

/**
 * CBAM certificates per tonne of goods in 2026 with the default emission values, after the free allocation.
 * Source: worked examples of cbamguide.com and projetcelsius.com (secondary); pairs without an example are shown without an amount.
 */
const CBAM: { hs: (h: string) => boolean; t: Record<string, number> }[] = [
  { hs: n4(["7206", "7207", "7208", "7209", "7210", "7211", "7212"]), t: { CN: 2.156, IN: 3.367, KR: 0.996, TR: 1.211 } },
  { hs: n4(["2523"]), t: { TR: 0.935, MA: 0.401 } },
  { hs: n4(["7601"]), t: { AE: 0.67 } },
  { hs: n4(["3102"]), t: { EG: 0.524, CN: 2.004 } },
];
const CBAM_HS = n4(["2523", "2507", "2716", "2804", "2808", "2814", "2834", "3102", "3105", "72", "7301", "7302", "7303", "7304", "7305", "7306", "7307", "7308", "7309", "7310", "7311", "7318", "7326", "76"]);

/** Surcharges on the duty or value charged with it. Sources: indiadutycalc.com, fnjassociates.co.ke, turnetfinance.ng (Nov–Dec 2026). */
const SURCHARGES: Record<string, { ofDuty?: number; ofValue?: number }> = {
  IN: { ofDuty: 10 }, // social welfare surcharge
  KE: { ofValue: 4.5 }, // import declaration fee 2.5% + railway levy 2%
  NG: { ofDuty: 7, ofValue: 1.5 }, // surcharge 7% of duty, CISS 1%, ETLS 0.5%
};
/** Income tax prepaid at import, set off later: % of the customs value, starting estimates. */
const ADVANCE_TAX: Record<string, number> = { ID: 2.5, PK: 5.5, BD: 5 };
const LEGALIZE = ["AE", "SA", "KW", "QA", "BH", "OM", "EG", "IQ", "JO", "LB", "LY", "SY", "AR", "DZ"];
const WAR = ["UA", "IL", "YE", "SD", "LB", "IQ", "RU", "SA", "AE", "QA", "KW", "BH", "IR", "EG", "JO", "DJ"];

/** Technology levy of Russia, roubles per piece, from December 2026. */
const TECH_LEVY: [string, number][] = [["847130", 746], ["851713", 373], ["851714", 75], ["851711", 149], ["851718", 37]];

type Ctx = {
  i: SheetInput; p: CostParams; scope: Scope; customs: boolean; cross: boolean; cargo: CargoClass; sanctions: SanctionsLevel;
  legs: { mode: string }[]; freightTotal: number; dutyTotal: number; vat: number; ratePct: number; method: string;
  teus: number | null; pieces: number | null;
  quote: (kind: PartnerKind, country: string, value: number, days?: number) => { amount: number; partner: string } | null;
};

export function extraCosts(c: Ctx): CostLine[] {
  const { i, p, scope, customs, cross, legs, freightTotal: freight, teus, pieces } = c;
  const out: CostLine[] = [];
  const h = (i.hs ?? "").replace(/\D/g, "");
  const usd = (v: number) => convert(v, "USD", i.currency, i.rates);
  const has = (cur: string) => cur === i.currency || (!!i.rates[cur] && !!i.rates[i.currency]);
  const tons = i.tons ?? 0;
  const pay = (seller: boolean): CostLine["payer"] => (seller ? "seller" : "buyer");
  const sea = legs.some((l) => l.mode === "SEA"), road = legs.some((l) => l.mode === "ROAD"), rail = legs.some((l) => l.mode === "RAIL");
  const cif = i.goods + freight;
  const eu = EU.includes(i.dest);
  const imp = pay(scope.importClear), exp = pay(scope.exportClear), main = pay(scope.main);
  type G = CostLine["group"];
  const count = (id: string, group: G, amount: number, payer: CostLine["payer"], args?: CostLine["args"], partner?: string) => { if (amount > 0) out.push({ id, group, amount, payer, args, partner }); };
  const maybe = (id: string, group: G, amount: number | null, payer: CostLine["payer"], args?: CostLine["args"], partner?: string) => {
    if (amount == null) out.push({ id, group, amount: null, payer, possible: true, args });
    else if (amount > 0) out.push({ id, group, amount, payer, optional: true, possible: true, args, partner });
  };
  const note = (id: string, group: G, payer: CostLine["payer"], args?: CostLine["args"]) => out.push({ id, group, amount: null, payer, info: true, possible: true, args });

  // ---------- Before dispatch and export ----------
  if (tons && !scope.preCarriage && legs.length) count("load.warehouse", "transport", usd(p.loadingPerTonUsd) * tons, "buyer");
  if (cross) {
    maybe("pack.export", "transport", (i.goods * p.packingPct) / 100, exp, { pct: p.packingPct });
    if (teus) maybe("pack.ispm", "transport", usd(p.ispmPerTeuUsd) * teus, exp);
    maybe("inspection.samples", "inspection", usd(p.samplesUsd), "buyer");
  }
  if (sea && teus) count("port.vgm", "port", usd(p.vgmPerTeuUsd) * teus, exp);
  if (customs) {
    if (i.origin === "CN") maybe("export.vatLoss", "export", null, "seller");
    if (LEGALIZE.includes(i.dest)) maybe("docs.legalization", "docs", usd(p.legalizationUsd), exp);
  }

  // ---------- Carrier's surcharges ----------
  if (legs.length) {
    maybe("freight.baf", "transport", (freight * p.bafPct) / 100, main, { pct: p.bafPct });
    if (sea && teus) maybe("freight.pss", "transport", usd(p.pssPerTeuUsd) * teus, main);
    if (sea && cross) maybe("freight.caf", "transport", (freight * p.cafPct) / 100, main, { pct: p.cafPct });
    if (sea && teus && (eu || EU.includes(i.origin))) count("freight.ets", "transport", usd(p.etsPerTeuUsd) * teus, main);
    if (sea && (WAR.includes(i.origin) || WAR.includes(i.dest))) {
      if (teus) maybe("freight.war", "transport", usd(p.warPerTeuUsd) * teus, main);
      maybe("insurance.war", "insurance", (cif * 1.1 * p.warCargoPct) / 100, pay(scope.insurance), { pct: p.warCargoPct });
    }
    if (sea && teus) maybe("freight.dropoff", "transport", usd(p.dropOffPerTeuUsd) * teus, main);
    if (cross) maybe("freight.forwarder", "transport", (freight * p.forwarderPct) / 100, main, { pct: p.forwarderPct });
    if (road && cross) maybe("freight.border", "transport", usd(p.borderUsd), main);
    if (road || rail) maybe("freight.idle", "transport", usd(p.truckIdleDayUsd), "buyer");
    if (sea) note("freight.canal", "transport", main);
    if (road) note("freight.tolls", "transport", main);
    if (rail && cross) note("freight.gauge", "transport", main);
    if (sea) maybe("insurance.average", "insurance", null, "buyer");
  }

  // ---------- Port and terminal ----------
  if (sea && i.dest === "US") count("import.hmf", "import", (i.goods * 0.125) / 100, imp); // harbor maintenance fee, 0.125% of the value
  if (sea && !teus && tons > 0 && tons < 15) maybe("port.lcl", "port", usd(p.lclPerTonUsd) * tons, main);
  if (sea && teus) maybe("port.seal", "port", usd(p.sealUsd) * teus, main);
  if (customs && !sea && legs.length) maybe("port.svh", "port", usd(p.svhDayUsd) * 3, imp, { days: 3 });

  // ---------- Customs ----------
  if (customs) {
    const s = SURCHARGES[i.dest];
    if (s) count("import.surcharge", "import", ((s.ofDuty ?? 0) * c.dutyTotal + (s.ofValue ?? 0) * cif) / 100, imp);
    if (["GH", "PK"].includes(i.dest)) maybe("import.surcharge", "import", null, imp);
    maybe("import.exam", "import", usd(p.examUsd), imp);
    if (i.dest === "US") {
      if (sea) count("import.isf", "import", usd(p.usIsfUsd), imp);
      count("import.bond", "import", Math.max(((i.goods + c.dutyTotal) * p.usBondPct) / 100, usd(p.usBondMinUsd)), imp);
      maybe("docs.importerOfRecord", "docs", null, "buyer");
      maybe("cert.usLabel", "certs", null, "buyer");
      maybe("insurance.liability", "insurance", usd(p.liabilityUsd), "buyer");
      if (between(h, 31, 31)) maybe("cert.usState", "certs", null, "buyer");
    }
    if (eu || ["EG", "RU", "BY", "KZ", "KG", "AM", "GB"].includes(i.dest)) count("import.preNotice", "import", usd(p.preNoticeUsd), main);
    if (legs.length > 1 || road || rail) maybe("import.transit", "import", usd(p.transitUsd), imp);
    maybe("import.valuation", "import", null, imp);
    if (h && (between(h, 1, 21) || between(h, 30, 30) || h.startsWith("49"))) maybe("import.vatReduced", "import", null, imp);
    const adv = ADVANCE_TAX[i.dest];
    if (adv) maybe("import.advanceTax", "import", (cif * adv) / 100, imp, { pct: adv });
    if (["US", "BR"].includes(i.dest)) maybe("import.localTax", "import", null, "buyer");
    note("import.fines", "import", imp);
  }

  // ---------- Permits ----------
  if (customs && h) {
    if (between(h, 84, 95) || between(h, 61, 64)) maybe("cert.annual", "certs", (usd(p.conformityUsd) * p.certAnnualPct) / 100, imp, { pct: p.certAnnualPct });
    if (between(h, 2, 24) || between(h, 30, 30) || between(h, 33, 34) || h.startsWith("9018") || h.startsWith("9021")) maybe("cert.registration", "certs", null, imp);
    if (between(h, 2, 22) && ["ID", "MY", "SA", "AE", "KW", "QA", "BH", "OM"].includes(i.dest)) maybe("cert.halal", "certs", null, exp);
    if (between(h, 28, 39) && (eu || ["GB", "KR", "TR"].includes(i.dest))) maybe("cert.reach", "certs", null, imp);
    if (eu || i.dest === "GB") { if (between(h, 84, 85) || between(h, 90, 90) || between(h, 95, 95)) maybe("cert.representative", "certs", null, exp); }
    maybe("cert.labels", "certs", null, exp);
  }
  if (i.dest === "RU" && pieces && has("RUB") && (between(h, 22, 22) || between(h, 24, 24) || between(h, 30, 30) || between(h, 61, 65) || ["3303", "3304", "3305", "4011", "0401", "0406", "2105", "9006"].some((x) => h.startsWith(x)))) maybe("cert.marking", "certs", convert(p.markingPerUnitRub * pieces, "RUB", i.currency, i.rates), imp);

  // ---------- Levies ----------
  if (customs && eu && CBAM_HS(h)) {
    const per = CBAM.find((x) => x.hs(h))?.t[i.origin];
    // Importers of up to 50 tonnes a year are exempt.
    if (per && tons > 50 && has("EUR")) count("levy.cbam", "levies", convert(per * tons * p.cbamEur, "EUR", i.currency, i.rates), imp, { per: per, price: p.cbamEur });
    else out.push({ id: tons > 0 && tons <= 50 ? "levy.cbamSmall" : "levy.cbamCheck", group: "levies", amount: null, payer: imp });
  }
  if (cross && ["RU", "KZ", "BY"].includes(i.dest) && n4(["8701", "8702", "8703", "8704", "8705", "8709", "8716", "8426", "8427", "8429", "8430", "8432", "8433"])(h)) out.push({ id: "levy.recycling", group: "levies", amount: null, payer: imp });
  if (cross && (["RU", "GB"].includes(i.dest) || eu)) maybe("levy.eco", "levies", null, imp);
  if (i.dest === "RU" && cross) {
    const tech = TECH_LEVY.find(([k]) => h.startsWith(k));
    if (tech && pieces && has("RUB")) count("levy.tech", "levies", convert(Math.min(tech[1], 5000) * pieces, "RUB", i.currency, i.rates), imp, { rub: tech[1] });
    // SPOT: security for VAT on road imports from the EAEU since 2026-07-01 (Belarus 2026-11-01), set off later: the cost is the money tied up.
    if (road && ["AM", "KZ", "KG", "BY"].includes(i.origin) && !n4(["2709", "2716"])(h)) count("levy.spot", "levies", (cif * 0.22 * c.ratePct * p.spotDays) / 365 / 100, imp, { days: p.spotDays });
  }
  if (customs && eu && n4(["0102", "0201", "0202", "0901", "1201", "1507", "1511", "1801", "1803", "1804", "1805", "1806", "4001", "4011", "41", "44", "47", "48", "9401", "9403"])(h)) maybe("levy.eudr", "levies", null, exp);

  // ---------- Money ----------
  if (cross) {
    if (c.sanctions === "restricted" || i.origin === "RU" || i.dest === "RU") {
      const q = c.quote("PAYMENT_AGENT", i.dest, i.goods);
      if (q) maybe("bank.payAgent.partner", "money", q.amount, "buyer", undefined, q.partner);
      else maybe("bank.payAgent", "money", (i.goods * p.payAgentPct) / 100, "buyer", { pct: p.payAgentPct });
    }
    maybe("money.hedge", "money", (i.goods * p.hedgePct) / 100, "buyer", { pct: p.hedgePct });
    if (c.method === "DEFERRED") maybe("insurance.credit", "insurance", (i.goods * p.creditInsPct) / 100, "seller", { pct: p.creditInsPct });
  }

  // ---------- After customs ----------
  if (legs.length) {
    const q = c.quote("UNLOADING", i.dest, i.goods);
    if (q) count("wh.unload", "after", q.amount, "buyer", undefined, q.partner);
    else if (tons) count("wh.unload", "after", usd(p.unloadPerTonUsd) * tons, "buyer");
    if (tons) maybe("wh.handling", "after", usd(p.warehousePerTonUsd) * tons, "buyer");
    const w = c.quote("WAREHOUSE", i.dest, i.goods, 30);
    if (w) maybe("wh.storage", "after", w.amount, "buyer", { days: 30 }, w.partner);
    else if (tons) maybe("wh.storage", "after", usd(p.storagePerTonDayAfterUsd) * tons * 30, "buyer", { days: 30 });
    if (n4(["10", "12", "15", "17", "25", "26", "27", "31", "69", "70"])(h)) maybe("risk.loss", "after", (i.goods * p.lossPct) / 100, "buyer", { pct: p.lossPct });
    note("risk.returns", "after", "seller");
  }
  if (cross) maybe("docs.translation", "docs", usd(p.translationUsd), "buyer");
  return out;
}
