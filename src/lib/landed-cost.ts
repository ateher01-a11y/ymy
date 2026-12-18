import { convert, type Rates } from "@/lib/money";
import type { Duty } from "@/lib/duties";
import { unionOf } from "@/lib/duties";
import { BANK_SERVICES, bankFeesFor, insuranceFor, type BankService } from "@/lib/trade-costs";

/**
 * Full cost sheet of a cross-border purchase: everything a buyer pays on top of the producer's price, split
 * between seller and buyer by the Incoterms rule of the price, so the "landed" price compares offers quoted
 * on different terms (EXW, FOB, CIF, DDP…) on one basis.
 *
 * Groups: transport (by legs), insurance, export (clearance, export duty, controls, VAT refund), import (duty,
 * VAT, customs fee, excise, anti-dumping, broker), certificates and permits, pre-shipment inspection, port
 * storage and demurrage, special cargo, bank services, cost of money, sanctions and counterparty check,
 * documents and e-signature, claims and arbitration.
 *
 * Amounts are estimates: typical published tariffs and ranges, not quotes. The operator overrides the
 * parameters in Admin → Finance (JSON over COST_DEFAULTS). Lines with amount null are flags whose size
 * depends on the case (excise, anti-dumping): shown, not summed.
 */

// ---------- Parameters ----------

export const COST_DEFAULTS = {
  exportClearanceUsd: 150, // export declaration through a broker, customs fee included
  importBrokerUsd: 200, // import declaration through a customs broker
  importFeeUsd: 50, // customs processing fee where no table below
  originCertUsd: 50, // certificate of origin (CT-1, Form A, EUR.1…)
  phytoUsd: 100, // phytosanitary certificate
  vetUsd: 150, // veterinary certificate
  conformityUsd: 400, // conformity declaration / certificate of the importing country, per batch
  inspectionPct: 0.25, // pre-shipment inspection (SGS, Bureau Veritas, Intertek), % of goods
  inspectionMinUsd: 350,
  freeDays: 7, // free storage at the port of discharge
  storagePerTeuDayUsd: 25,
  storagePerTonDayUsd: 1,
  demurragePerTeuDayUsd: 75,
  dangerousPct: 30, // freight surcharge for dangerous goods (IMDG / ADR / RID)
  dangerousDocsUsd: 150, // DG declaration, packing certificate
  reeferPct: 60, // refrigerated transport
  oversizePct: 50, // out-of-gauge / heavy-lift
  oversizePermitUsd: 300, // road permits and escort
  docsSeaUsd: 60, // bill of lading
  docsRailUsd: 40, // rail waybill (CIM / SMGS)
  docsRoadUsd: 15, // CMR
  esignUsd: 0, // electronic signature on the platform
  counterpartyCheckUsd: 0, // on the platform: registry + sanctions screening
  claimDays: 14, // claims period after acceptance
  /** Buyer's cost of capital, % a year, by currency of the deal. */
  moneyPct: { RUB: 18, USD: 7, EUR: 5, CNY: 4, TRY: 40, INR: 9, KZT: 15, AED: 6, GBP: 6, JPY: 2 } as Record<string, number>,
  moneyPctDefault: 8,
};
export type CostParams = typeof COST_DEFAULTS;

export function mergeCostParams(json: string | null | undefined): CostParams {
  if (!json) return COST_DEFAULTS;
  try {
    const over = JSON.parse(json) as Partial<CostParams>;
    return { ...COST_DEFAULTS, ...over, moneyPct: { ...COST_DEFAULTS.moneyPct, ...(over.moneyPct ?? {}) } };
  } catch {
    return COST_DEFAULTS;
  }
}

// ---------- Incoterms ----------

export const INCOTERMS = ["EXW", "FCA", "FAS", "FOB", "CPT", "CFR", "CIP", "CIF", "DAP", "DPU", "DDP"] as const;
/** What the seller's price covers, cumulative from EXW to DDP. */
export type Scope = { exportClear: boolean; preCarriage: boolean; main: boolean; insurance: boolean; onCarriage: boolean; importClear: boolean };
export function sellerScope(term: string | null | undefined): Scope {
  const t = (term ?? "EXW").toUpperCase();
  const i = ["EXW", "F", "C", "CI", "D", "DDP"].indexOf(
    t === "EXW" ? "EXW" : ["FCA", "FAS", "FOB"].includes(t) ? "F" : ["CPT", "CFR"].includes(t) ? "C" : ["CIP", "CIF"].includes(t) ? "CI" : ["DAP", "DPU"].includes(t) ? "D" : t === "DDP" ? "DDP" : "EXW",
  );
  // D-terms: the seller carries the risk to destination, so it insures for itself.
  return { exportClear: i >= 1, preCarriage: i >= 1, main: i >= 2, insurance: i >= 3, onCarriage: i >= 4, importClear: i >= 5 };
}

// ---------- Cargo class ----------

export const CARGO_CLASSES = ["GENERAL", "DANGEROUS", "REEFER", "OVERSIZE"] as const;
export type CargoClass = (typeof CARGO_CLASSES)[number];

/** Cargo class from the product's own field, otherwise a guess by HS code. */
export function cargoClassOf(explicit: string | null | undefined, hs: string | null | undefined): CargoClass {
  if (explicit && (CARGO_CLASSES as readonly string[]).includes(explicit)) return explicit as CargoClass;
  const h = (hs ?? "").replace(/\D/g, "");
  if (!h) return "GENERAL";
  const ch = h.slice(0, 2), h4 = h.slice(0, 4);
  if (["2709", "2710", "2711", "2801", "2806", "2807", "2808", "2814", "2815", "3601", "3602", "3603", "3604", "3605", "3606"].includes(h4) || ch === "36") return "DANGEROUS";
  if (["02", "03", "04"].includes(ch) || ["0805", "0806", "0808", "0810", "0811", "1601", "1602", "1604"].includes(h4)) return "REEFER";
  if (["8429", "8430", "8426", "8601", "8602", "8603", "8604", "8605", "8606", "8901", "8902", "8905", "8502", "7308"].includes(h4)) return "OVERSIZE";
  return "GENERAL";
}

// ---------- Export side ----------

/** Export duties and controls by exporting country and HS prefix. Rates change often: shown as estimates. */
export const EXPORT_MEASURES: { country: string; hs: string; dutyPct?: number; kind: "duty" | "quota" | "licence" | "ban" }[] = [
  { country: "RU", hs: "4403", dutyPct: 80, kind: "duty" }, // unprocessed coniferous roundwood, prohibitive rate
  { country: "RU", hs: "1001", kind: "quota" }, // wheat: floating duty and seasonal quota
  { country: "RU", hs: "1003", kind: "quota" }, // barley
  { country: "RU", hs: "1005", kind: "quota" }, // maize
  { country: "RU", hs: "1206", dutyPct: 50, kind: "duty" }, // sunflower seed
  { country: "RU", hs: "1512", kind: "quota" }, // sunflower oil: floating duty
  { country: "RU", hs: "3102", kind: "quota" }, // nitrogen fertilisers
  { country: "RU", hs: "3105", kind: "quota" },
  { country: "ID", hs: "2604", kind: "ban" }, // nickel ore
  { country: "ID", hs: "2603", kind: "licence" }, // copper concentrate
  { country: "ID", hs: "1511", kind: "duty", dutyPct: 7.5 }, // palm oil: levy + duty, varies monthly
  { country: "IN", hs: "1006", kind: "licence" }, // rice: restrictions change by season
  { country: "IN", hs: "1701", kind: "quota" }, // sugar
  { country: "CN", hs: "2805", kind: "licence" }, // rare-earth metals
  { country: "CN", hs: "8112", kind: "licence" }, // gallium, germanium, antimony
  { country: "AR", hs: "1201", kind: "duty", dutyPct: 26 }, // soybeans
  { country: "AR", hs: "2304", kind: "duty", dutyPct: 24.5 }, // soybean meal
  { country: "UA", hs: "1206", kind: "duty", dutyPct: 10 }, // sunflower seed
  { country: "KZ", hs: "1001", kind: "quota" },
];
/** Goods that always need an export / import licence (arms, dual use, nuclear, explosives). */
const LICENCE_HS = ["93", "2844", "2845", "3601", "3602", "3603", "8710", "8526", "8802", "8806"];

export function exportMeasures(country: string, hs: string | null | undefined) {
  const h = (hs ?? "").replace(/\D/g, "");
  if (!h) return [];
  const list = EXPORT_MEASURES.filter((m) => m.country === country && h.startsWith(m.hs));
  if (LICENCE_HS.some((p) => h.startsWith(p))) list.push({ country, hs: h.slice(0, 4), kind: "licence" });
  return list;
}

// ---------- Import side ----------

/** EAEU customs processing fee (RU scale, roubles by customs value in roubles). */
const EAEU_FEE_RUB: [number, number][] = [[200_000, 1_231], [450_000, 2_462], [1_200_000, 4_924], [2_700_000, 13_541], [4_200_000, 18_465], [5_500_000, 21_344], [7_000_000, 24_621], [8_000_000, 27_234], [9_000_000, 28_500], [10_000_000, 29_700], [Infinity, 73_860]];
const EAEU = ["RU", "BY", "KZ", "AM", "KG"];

function customsFee(importer: string, value: number, currency: string, rates: Rates, p: CostParams) {
  const usd = (v: number) => convert(v, "USD", currency, rates);
  if (EAEU.includes(importer)) {
    const rubValue = convert(value, currency, "RUB", rates);
    const fee = EAEU_FEE_RUB.find(([max]) => rubValue <= max)![1];
    return convert(fee, "RUB", currency, rates);
  }
  if (importer === "US") return Math.min(Math.max(value * 0.003464, usd(33.58)), usd(651.5)); // merchandise processing fee
  if (["CN", "HK", "SG", "AE"].includes(importer) || EU_LIKE.includes(importer)) return 0; // no ad valorem fee; broker line covers the work
  return usd(p.importFeeUsd);
}
const EU_LIKE = ["AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"];

/** Excisable goods: alcohol, tobacco, fuels, cars, sugar drinks. The rate depends on the country and product strength. */
const EXCISE_HS = ["2203", "2204", "2205", "2206", "2207", "2208", "2402", "2403", "2404", "2710", "8703", "8711", "2202"];

/**
 * Trade-defence measures (anti-dumping, countervailing, safeguard) known to apply to a pair and HS heading.
 * The duty depends on the producer: shown as a flag to check, not summed.
 */
const TRADE_DEFENCE: { importers: string[]; exporters: string[]; hs: string[] }[] = [
  { importers: [...EU_LIKE], exporters: ["CN"], hs: ["7208", "7209", "7210", "7219", "7225", "7304", "7306", "7318", "7604", "7606", "7607", "8711", "7019", "2804", "2918", "3824"] },
  { importers: ["US"], exporters: ["CN", "VN", "TH", "MY", "KH"], hs: ["7208", "7210", "7304", "7306", "7318", "7604", "7606", "8541", "9403", "4412", "7019"] },
  { importers: EAEU, exporters: ["CN"], hs: ["7304", "7306", "8545", "7318", "8481", "7019", "6911", "8708"] },
  { importers: EAEU, exporters: ["UA", "IN"], hs: ["7304", "8545"] },
  { importers: ["IN"], exporters: ["CN"], hs: ["2914", "2917", "2933", "3902", "3907", "7019", "7304", "8541"] },
  { importers: ["TR"], exporters: ["CN", "IN", "VN"], hs: ["5402", "5509", "7208", "7304", "8516", "6907"] },
  { importers: ["BR", "AR", "MX"], exporters: ["CN"], hs: ["7208", "7304", "7306", "6907", "7019"] },
];
export function tradeDefence(importer: string, exporter: string, hs: string | null | undefined) {
  const h = (hs ?? "").replace(/\D/g, "");
  if (!h || importer === exporter) return false;
  return TRADE_DEFENCE.some((m) => m.importers.includes(importer) && m.exporters.includes(exporter) && m.hs.some((p) => h.startsWith(p)));
}

// ---------- Certificates ----------

export type CertKind = "origin" | "phyto" | "vet" | "conformity" | "licence" | "dg";
export function certificatesFor(hs: string | null | undefined, crossBorder: boolean, cargo: CargoClass): CertKind[] {
  const h = (hs ?? "").replace(/\D/g, "");
  const ch = Number(h.slice(0, 2));
  const out: CertKind[] = [];
  if (crossBorder) out.push("origin");
  if (h && ch >= 6 && ch <= 14) out.push("phyto");
  if (h && ((ch >= 1 && ch <= 5) || ch === 16)) out.push("vet");
  if (h && [84, 85, 87, 94, 95, 61, 62, 63, 64, 39, 40, 33, 34, 69, 70, 73, 90].includes(ch)) out.push("conformity");
  if (h && LICENCE_HS.some((p) => h.startsWith(p))) out.push("licence");
  if (cargo === "DANGEROUS") out.push("dg");
  return out;
}

// ---------- Sanctions ----------

/** Countries under comprehensive embargoes, and jurisdictions with broad sanctions against each other. */
const EMBARGOED = ["KP", "IR", "SY", "CU"];
const RESTRICTED_PAIRS: { a: string[]; b: string[] }[] = [
  { a: ["RU", "BY"], b: [...EU_LIKE, "US", "GB", "CA", "AU", "NZ", "JP", "CH", "NO", "IS", "LI", "KR", "SG", "TW", "UA"] },
  { a: ["VE"], b: ["US"] },
  { a: ["MM"], b: [...EU_LIKE, "US", "GB", "CA"] },
];
export type SanctionsLevel = "none" | "restricted" | "embargo";
export function sanctionsLevel(a: string, b: string): SanctionsLevel {
  if (a === b) return "none";
  if (EMBARGOED.includes(a) || EMBARGOED.includes(b)) return "embargo";
  if (RESTRICTED_PAIRS.some((p) => (p.a.includes(a) && p.b.includes(b)) || (p.a.includes(b) && p.b.includes(a)))) return "restricted";
  return "none";
}

// ---------- Arbitration ----------

export const ARBITRATION = ["PLATFORM_ICC", "ICC", "LCIA", "SIAC", "HKIAC", "ICAC_RF", "CIETAC", "ISTAC", "DIAC", "COURT_SELLER", "COURT_BUYER"] as const;
/** A neutral default for the pair: the platform mediates first, then an institution both sides usually accept. */
export function defaultArbitration(a: string, b: string): (typeof ARBITRATION)[number] {
  const pair = [a, b];
  if (pair.every((c) => EAEU.includes(c))) return "ICAC_RF";
  if (pair.includes("CN") && pair.some((c) => EAEU.includes(c))) return "HKIAC";
  if (pair.includes("CN")) return "SIAC";
  if (pair.includes("TR")) return "ISTAC";
  if (pair.includes("AE")) return "DIAC";
  return "PLATFORM_ICC";
}

// ---------- The sheet ----------

export type LineGroup = "transport" | "insurance" | "export" | "import" | "certs" | "inspection" | "port" | "special" | "bank" | "money" | "compliance" | "docs";
export type CostLine = {
  id: string;
  group: LineGroup;
  amount: number | null; // null: depends on the case, flag only
  payer: "seller" | "buyer";
  optional?: boolean; // not summed unless chosen (inspection, guarantees)
  info?: boolean; // shown for the picture, never summed (VAT refund, claims, platform commission)
  args?: Record<string, string | number>;
};
export type Sheet = {
  lines: CostLine[];
  goods: number;
  currency: string;
  incoterm: string;
  scope: Scope;
  buyerExtra: number; // on top of the goods, paid by the buyer, without VAT and optional lines
  sellerInside: number; // costs the seller's price already covers
  vat: number; // import VAT, usually recoverable for a business buyer
  total: number; // goods + buyerExtra
  days: number; // money and goods in transit: production/stock + transit + clearance
  cargo: CargoClass;
  sanctions: SanctionsLevel;
  certs: CertKind[];
  arbitration: (typeof ARBITRATION)[number];
};

type Leg = { mode: string; rub: number; days: number; teus?: number };

export type SheetInput = {
  goods: number;
  currency: string;
  rates: Rates;
  incoterm: string | null | undefined;
  origin: string; // country of the seller's shipping point
  dest: string; // buyer's country
  hs?: string | null;
  qty: number;
  tons?: number | null;
  /** Delivery of the whole lot in the goods currency, and its legs (roubles) to split pre / main / on-carriage. */
  freight?: { total: number; legs: Leg[]; days: number } | null;
  duty?: Duty | null;
  cargo?: string | null;
  payment?: string | null;
  supplyDays?: number; // to dispatch: 0 from stock, months of production otherwise
  inspection?: boolean;
  commissionPct?: number;
  params?: CostParams;
  bank?: Record<string, BankService>;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function costSheet(i: SheetInput): Sheet {
  const p = i.params ?? COST_DEFAULTS;
  const usd = (v: number) => convert(v, "USD", i.currency, i.rates);
  const scope = sellerScope(i.incoterm);
  const cross = i.origin !== i.dest;
  const union = cross ? unionOf(i.origin, i.dest) : null;
  const customs = cross && !union; // a customs border between the two
  const cargo = cargoClassOf(i.cargo, i.hs);
  const lines: CostLine[] = [];
  const add = (l: CostLine) => lines.push({ ...l, amount: l.amount == null ? null : round2(l.amount) });
  const by = (seller: boolean): CostLine["payer"] => (seller ? "seller" : "buyer");

  // Transport: the longest leg is the main carriage; legs before it are pre-carriage, after it on-carriage.
  const legs = i.freight?.legs ?? [];
  const legRub = legs.reduce((s, l) => s + l.rub, 0);
  const mainIx = legs.length ? legs.reduce((m, l, k) => (l.rub > legs[m].rub ? k : m), 0) : -1;
  const share = (k: number) => (legRub > 0 ? (legs[k].rub / legRub) * (i.freight?.total ?? 0) : 0);
  const mainMode = mainIx >= 0 ? legs[mainIx].mode : null;
  let mainFreight = 0;
  legs.forEach((l, k) => {
    const part = k < mainIx ? "pre" : k === mainIx ? "main" : "on";
    const seller = part === "pre" ? scope.preCarriage : part === "main" ? scope.main : scope.onCarriage;
    if (part === "main") mainFreight = share(k);
    add({ id: `freight.${part}`, group: "transport", amount: share(k), payer: by(seller), args: { mode: l.mode } });
  });

  // Special cargo: surcharge on every leg, paid with the leg.
  if (cargo !== "GENERAL" && legs.length) {
    const pct = cargo === "DANGEROUS" ? p.dangerousPct : cargo === "REEFER" ? p.reeferPct : p.oversizePct;
    const sellerPart = legs.reduce((s, _l, k) => s + ((k < mainIx ? scope.preCarriage : k === mainIx ? scope.main : scope.onCarriage) ? share(k) : 0), 0);
    const buyerPart = (i.freight?.total ?? 0) - sellerPart;
    if (sellerPart > 0) add({ id: `special.${cargo}`, group: "special", amount: (sellerPart * pct) / 100, payer: "seller", args: { pct } });
    if (buyerPart > 0) add({ id: `special.${cargo}`, group: "special", amount: (buyerPart * pct) / 100, payer: "buyer", args: { pct } });
    if (cargo === "DANGEROUS") add({ id: "special.dgDocs", group: "special", amount: usd(p.dangerousDocsUsd), payer: by(scope.exportClear) });
    if (cargo === "OVERSIZE" && legs.some((l) => l.mode === "ROAD")) add({ id: "special.permits", group: "special", amount: usd(p.oversizePermitUsd), payer: by(scope.main) });
  }

  // Insurance: the party carrying the risk on the main carriage insures it.
  const freightTotal = i.freight?.total ?? 0;
  if (legs.length) {
    const ins = insuranceFor({ goods: i.goods, freight: freightTotal, currency: i.currency, mode: mainMode, incoterm: i.incoterm, rates: i.rates });
    add({ id: "insurance", group: "insurance", amount: ins.premium, payer: by(scope.insurance || scope.onCarriage), args: { pct: ins.ratePct } });
  }

  // Export side.
  const exp = exportMeasures(i.origin, i.hs);
  if (customs) {
    add({ id: "export.clearance", group: "export", amount: usd(p.exportClearanceUsd), payer: by(scope.exportClear) });
    for (const m of exp) {
      if (m.kind === "duty" && m.dutyPct != null) add({ id: "export.duty", group: "export", amount: (i.goods * m.dutyPct) / 100, payer: by(scope.exportClear), args: { pct: m.dutyPct } });
      else add({ id: `export.${m.kind}`, group: "export", amount: null, payer: by(scope.exportClear) });
    }
    add({ id: "export.vatRefund", group: "export", amount: null, payer: "seller", info: true });
  }

  // Import side: customs value = goods + transport to the border + insurance (CIF basis).
  const dutyValue = i.goods + freightTotal;
  let vat = 0;
  if (customs) {
    const d = i.duty;
    if (d && d.dutyPct != null) add({ id: "import.duty", group: "import", amount: (dutyValue * d.dutyPct) / 100, payer: by(scope.importClear), args: { pct: d.dutyPct } });
    else add({ id: "import.dutyUnknown", group: "import", amount: null, payer: by(scope.importClear) });
    add({ id: "import.fee", group: "import", amount: customsFee(i.dest, dutyValue, i.currency, i.rates, p), payer: by(scope.importClear) });
    add({ id: "import.broker", group: "import", amount: usd(p.importBrokerUsd), payer: by(scope.importClear) });
    const h = (i.hs ?? "").replace(/\D/g, "");
    if (h && EXCISE_HS.some((x) => h.startsWith(x))) add({ id: "import.excise", group: "import", amount: null, payer: by(scope.importClear) });
    if (tradeDefence(i.dest, i.origin, i.hs)) add({ id: "import.antidumping", group: "import", amount: null, payer: by(scope.importClear) });
    if (d?.vatPct != null) vat = ((dutyValue + (d.dutyPct != null ? (dutyValue * d.dutyPct) / 100 : 0)) * d.vatPct) / 100;
  }

  // Certificates and permits: export ones with export clearance, the importing country's conformity with import.
  const certs = certificatesFor(i.hs, cross, cargo);
  for (const c of certs) {
    if (c === "dg") continue; // in special cargo
    if (c === "origin" && !customs) continue; // inside a customs union origin needs no certificate
    const amount = c === "origin" ? usd(p.originCertUsd) : c === "phyto" ? usd(p.phytoUsd) : c === "vet" ? usd(p.vetUsd) : c === "conformity" ? (customs ? usd(p.conformityUsd) : null) : null;
    if (c === "conformity" && !customs) continue;
    add({ id: `cert.${c}`, group: "certs", amount, payer: by(c === "conformity" ? scope.importClear : scope.exportClear) });
  }

  // Pre-shipment inspection, chosen by the buyer.
  if (cross) add({ id: "inspection", group: "inspection", amount: Math.max((i.goods * p.inspectionPct) / 100, usd(p.inspectionMinUsd)), payer: "buyer", optional: !i.inspection, args: { pct: p.inspectionPct } });

  // Port storage and demurrage at the port of discharge: free days against the expected clearance time.
  const sea = legs.some((l) => l.mode === "SEA");
  const clearDays = customs ? 3 + (certs.some((c) => c === "phyto" || c === "vet" || c === "conformity") ? 2 : 0) : 0;
  if (sea) {
    const teus = legs.find((l) => l.mode === "SEA")?.teus;
    const over = Math.max(0, clearDays - p.freeDays);
    const perDay = teus ? usd(p.storagePerTeuDayUsd) * teus : usd(p.storagePerTonDayUsd) * (i.tons ?? 0);
    add({ id: "port.storage", group: "port", amount: over * perDay, payer: by(scope.importClear), args: { free: p.freeDays, days: clearDays, perDay: Math.round(perDay) } });
    if (teus) add({ id: "port.demurrage", group: "port", amount: 0, payer: by(scope.importClear), args: { perDay: Math.round(usd(p.demurragePerTeuDayUsd) * teus) } });
  }

  // Bank services of the payment method, on the amount paid to the seller.
  const method = i.payment ?? "SAFE_DEAL";
  const bank = bankFeesFor({ method, amount: i.goods, currency: i.currency, rates: i.rates, crossBorder: cross, days: Math.max(90, (i.supplyDays ?? 0) + (i.freight?.days ?? 0)), services: i.bank ?? BANK_SERVICES });
  const SELLER_BANK = ["lcAdvising", "lcConfirmation", "lcDocuments", "performanceGuarantee"];
  for (const f of bank.fees) add({ id: `bank.${f.id}`, group: "bank", amount: f.amount, payer: SELLER_BANK.includes(f.id) ? "seller" : "buyer" });

  // Cost of money: the buyer's prepayment waits for production, transit and clearance.
  const days = Math.round((i.supplyDays ?? 0) + (i.freight?.days ?? 0) + clearDays);
  const prepaid = ["SAFE_DEAL", "BANK_TRANSFER", "LC", "COLLECTION"].includes(method);
  const waitDays = method === "COLLECTION" ? Math.round(i.freight?.days ?? 0) : days;
  const ratePct = p.moneyPct[i.currency] ?? p.moneyPctDefault;
  if (prepaid && waitDays > 0) add({ id: "money", group: "money", amount: (i.goods * ratePct * waitDays) / 365 / 100, payer: "buyer", args: { pct: ratePct, days: waitDays } });

  // Sanctions and counterparty check; documents and e-signature; claims and arbitration.
  const sanctions = sanctionsLevel(i.origin, i.dest);
  add({ id: "compliance.check", group: "compliance", amount: usd(p.counterpartyCheckUsd), payer: "buyer", args: { level: sanctions } });
  const mainDocs = mainMode === "SEA" ? p.docsSeaUsd : mainMode === "RAIL" ? p.docsRailUsd : mainMode ? p.docsRoadUsd : 0;
  if (mainDocs) add({ id: "docs.transport", group: "docs", amount: usd(mainDocs), payer: by(scope.main), args: { mode: mainMode ?? "" } });
  add({ id: "docs.esign", group: "docs", amount: usd(p.esignUsd), payer: "buyer" });
  const arbitration = defaultArbitration(i.origin, i.dest);
  add({ id: "docs.claims", group: "docs", amount: null, payer: "buyer", info: true, args: { days: p.claimDays, forum: arbitration } });
  if (i.commissionPct) add({ id: "commission", group: "docs", amount: (i.goods * i.commissionPct) / 100, payer: "seller", info: true, args: { pct: i.commissionPct } });

  const counted = (l: CostLine) => l.amount != null && !l.optional && !l.info;
  const buyerExtra = round2(lines.filter((l) => l.payer === "buyer" && counted(l)).reduce((s, l) => s + l.amount!, 0));
  const sellerInside = round2(lines.filter((l) => l.payer === "seller" && counted(l) && l.id !== "commission").reduce((s, l) => s + l.amount!, 0));
  void mainFreight;
  return { lines, goods: round2(i.goods), currency: i.currency, incoterm: (i.incoterm ?? "EXW").toUpperCase(), scope, buyerExtra, sellerInside, vat: round2(vat), total: round2(i.goods + buyerExtra), days, cargo, sanctions, certs, arbitration };
}
