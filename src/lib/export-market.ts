import { territoryOf, UNIONS } from "@/lib/duties";
import { costSheet, type CostLine, type CostParams, type Sheet } from "@/lib/landed-cost";
import type { Duty } from "@/lib/duties";
import type { Rates } from "@/lib/money";
import type { PartnerTariff } from "@/lib/partner-rates";
import type { BankService } from "@/lib/trade-costs";

/**
 * Price of an export lot on a warehouse in the buyer's country and the same calculation backwards (what the factory
 * has to charge to meet a competitor's price there).
 *
 * The cost sheet (lib/landed-cost) gives everything up to customs clearance, duties by origin included. This module adds
 * haulage from the border, the warehouse at the visitor's prices (they replace the sheet's own warehouse lines), one-off
 * admission costs, a reserve for a US customs exam and the importer's margin.
 */

/** Intensive US customs exam: its price and assumed probability give a reserve in every lot. */
const US_EXAM = { usd: 3000, pct: 5 } as const;
/** Warehouse prices from US public price lists: a starting point the visitor replaces for any other country. */
export const WAREHOUSE = { unload: 500, palletIn: 8.75, palletMonth: 19.37, moneyPct: 7 } as const;

export const MODES = ["SEA", "ROAD", "RAIL"] as const;
export type Mode = (typeof MODES)[number];

export type LotInput = {
  goods: number; // the lot on FOB (sea) or FCA terms, US dollars
  origin: string;
  dest: string;
  mode: Mode;
  qty: number;
  unit: string; // "pcs": duties per piece can be counted
  hs?: string;
  duty: Duty | null;
  tons: number;
  containers: number;
  pallets: number;
  freight: number; // main carriage of the lot to the port or border terminal
  freightDays: number;
  haulage: number; // port or terminal → warehouse, per container
  months: number; // average time in the warehouse
  setup: number; // one-off tests, label, registrations
  lots: number; // lots the one-off costs are spread over
  unload: number; // per container
  palletIn: number; // receiving, per pallet
  palletMonth: number; // storage, per pallet and month
  moneyPct: number; // cost of money in the stock, % a year
  marginPct: number; // importer's margin on cost
};

export type LotResult = {
  sheet: Sheet;
  lines: CostLine[]; // the buyer's lines of the sheet and the added ones, grouped in the order of the route
  dutyKnown: boolean;
  /** Cost of the lot at each point of sale. */
  port: number;
  delivered: number;
  warehouse: number;
  /** The same with the importer's margin: the wholesale price. */
  price: { port: number; delivered: number; warehouse: number };
};

type Ctx = { rates: Rates; params?: CostParams; bank?: Record<string, BankService>; partners?: PartnerTariff[] };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function exportLot(i: LotInput, ctx: Ctx): LotResult {
  const sheet = costSheet({
    goods: i.goods, currency: "USD", rates: ctx.rates, incoterm: i.mode === "SEA" ? "FOB" : "FCA", origin: i.origin, dest: i.dest, hs: i.hs, qty: i.qty, unit: i.unit, tons: i.tons,
    freight: { total: i.freight, legs: [{ mode: i.mode, rub: 1, days: i.freightDays, teus: i.containers * 2 }], days: i.freightDays },
    duty: i.duty, payment: "BANK_TRANSFER", params: ctx.params, bank: ctx.bank, partners: ctx.partners,
  });
  const buyer = sheet.lines.filter((l) => l.payer === "buyer" && !l.optional && !l.info && !l.possible);
  const own = buyer.filter((l) => l.id.startsWith("wh."));
  const counted = buyer.filter((l) => !own.includes(l));
  const line = (id: string, group: CostLine["group"], amount: number, args?: CostLine["args"]): CostLine[] => (amount > 0 ? [{ id, group, amount: round2(amount), payer: "buyer", args }] : []);

  const customs = i.dest === "US" ? line("import.examReserve", "import", (US_EXAM.usd * US_EXAM.pct) / 100, { pct: US_EXAM.pct }) : [];
  const haul = line("port.drayage", "after", i.haulage * i.containers);
  const setup = line("setup", "certs", i.setup / Math.max(1, i.lots), { lots: i.lots });
  const base = round2(sheet.total - sum(own) + sum(customs) + sum(setup));
  const delivered = round2(base + sum(haul));
  const stock = [
    ...line("wh.unload", "after", i.unload * i.containers),
    ...line("wh.handling", "after", i.palletIn * i.pallets),
    ...line("wh.storage", "after", i.palletMonth * i.pallets * i.months, { months: i.months }),
    ...line("wh.money", "after", (delivered * i.moneyPct * i.months) / 1200, { pct: i.moneyPct, months: i.months }),
  ];
  const warehouse = round2(delivered + sum(stock));
  const withMargin = (v: number) => round2(v * (1 + i.marginPct / 100));
  const order: CostLine["group"][] = ["transport", "special", "insurance", "import", "levies", "certs", "inspection", "bank", "docs", "compliance", "port", "money", "after"];
  return {
    sheet,
    lines: [...counted, ...customs, ...setup, ...haul, ...stock].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group)),
    dutyKnown: i.duty?.dutyPct != null,
    port: base, delivered, warehouse,
    price: { port: withMargin(base), delivered: withMargin(delivered), warehouse: withMargin(warehouse) },
  };
}

function sum(lines: CostLine[]) {
  return lines.reduce((s, l) => s + (l.amount ?? 0), 0);
}

/**
 * The factory value of the lot at which the wholesale price from the warehouse equals `target`; null when the market
 * price doesn't cover even the costs. The price grows with the goods value (duties and fees with minimums), so
 * halving the interval finds it.
 */
export function factoryPrice(i: LotInput, target: number, ctx: Ctx): number | null {
  const price = (goods: number) => exportLot({ ...i, goods }, ctx).price.warehouse;
  if (!(target > 0) || price(0.01) > target) return null;
  let lo = 0, hi = target;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (price(mid) > target) hi = mid;
    else lo = mid;
  }
  return round2(lo);
}

/** The readiness questions, in the order they stop a shipment. Texts are in the dictionary (bx.export.questions). */
export const QUESTIONS = ["importer", "composition", "lab", "label", "originMark", "states", "rules", "packing", "rival", "stock", "pilot"] as const;
export type Question = (typeof QUESTIONS)[number];
/** State rules are a US matter; elsewhere the question is about the mandatory documents. */
export const questionsFor = (dest: string) => QUESTIONS.filter((q) => q !== (dest === "US" ? "rules" : "states"));

/**
 * Markets with their own requirements in the dictionary (bx.export.markets), with the official page to check them.
 * To add a country: a line here and a block of the same key in the dictionaries.
 */
export const MARKETS = {
  US: { countries: ["US"], tariff: "https://hts.usitc.gov/", source: "https://www.cbp.gov/trade/basic-import-export" },
  EU: { countries: UNIONS.EU, tariff: "https://taxation-customs.ec.europa.eu/customs/calculation-customs-duties/customs-tariff/eu-customs-tariff-taric_en", source: "https://trade.ec.europa.eu/access-to-markets/en/home" },
  EAEU: { countries: UNIONS.EAEU, tariff: "https://eec.eaeunion.org/comission/department/catr/", source: "https://eec.eaeunion.org/comission/department/deptexreg/tr/" },
  GB: { countries: ["GB"], tariff: "https://www.trade-tariff.service.gov.uk/", source: "https://www.gov.uk/guidance/placing-manufactured-goods-on-the-market-in-great-britain" },
  CN: { countries: ["CN"], tariff: null, source: "https://www.trade.gov/country-commercial-guides/china-standards-trade" },
  IN: { countries: ["IN"], tariff: null, source: "https://www.trade.gov/country-commercial-guides/india-standards-trade" },
  TR: { countries: ["TR"], tariff: null, source: "https://www.trade.gov/country-commercial-guides/turkey-standards-trade" },
  SA: { countries: ["SA"], tariff: null, source: "https://www.trade.gov/country-commercial-guides/saudi-arabia-standards-trade" },
} as const satisfies Record<string, { countries: readonly string[]; tariff: string | null; source: string }>;
export type MarketId = keyof typeof MARKETS;
export const marketOf = (country: string) => (Object.keys(MARKETS) as MarketId[]).find((k) => (MARKETS[k].countries as readonly string[]).includes(country)) ?? null;

/** Countries shown first on the section page. */
export const FEATURED = ["US", "DE", "CN", "RU", "TR", "IN", "GB", "SA", "AE", "KZ"];

/** Countries without a sea port of their own: the cargo arrives by land. */
const LANDLOCKED = "AD AF AM AT AZ BF BI BO BT BW BY CF CH CZ ET HU KG KZ LA LI LS LU MD MK ML MN MW NE NP PY RS RW SK SM SS SZ TD TJ TM UG UZ VA ZM ZW".split(" ");
export const defaultMode = (dest: string): Mode => (LANDLOCKED.includes(dest) ? "RAIL" : "SEA");

/** Countries whose tariff is loaded, from the customs territories that have one. */
export const countriesWithTariff = (codes: string[], territories: string[]) => codes.filter((c) => territories.includes(territoryOf(c)));
