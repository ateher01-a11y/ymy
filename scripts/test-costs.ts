/** Checks of the cost sheet and tariff parsers: npm run test:costs. No database, no network. */
import assert from "node:assert/strict";
import test from "node:test";
import { costSheet, type SheetInput } from "../src/lib/landed-cost";
import { dutyFor, type Duty, type TariffData } from "../src/lib/duties";
import { parseCommodity, parseHts, parseTariffCsv, pickLeaves } from "../src/lib/tariff-live";
import { parseRate, rateAmount, rateText } from "../src/lib/tariff-rate";
import { readPartnerCsv } from "../src/lib/partner-rates";

const rates = { USD: 1, RUB: 80, EUR: 0.9, KZT: 500, BYN: 3.2 };
const line = (s: ReturnType<typeof costSheet>, id: string) => s.lines.find((l) => l.id === id);
const near = (a: number | null | undefined, b: number, eps = 0.02) => assert.ok(a != null && Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const input = (o: Partial<SheetInput>): SheetInput => ({
  goods: 100_000, currency: "USD", rates, incoterm: "FOB", origin: "CN", dest: "RU", hs: "841300", qty: 100, unit: "pcs", tons: 20,
  freight: { total: 5000, legs: [{ mode: "SEA", rub: 300_000, days: 30, teus: 1, handlingRub: 30_000, to: { id: "spb" } }, { mode: "ROAD", rub: 100_000, days: 2 }], days: 32 },
  now: new Date("2026-12-22"), ...o,
});
const wits = (hs6: string, ratePct: number): TariffData => ({ year: 2023, status: "OK", lines: [{ hs6, ratePct, specific: false }] });

test("rates as the tariffs write them", () => {
  assert.deepEqual(parseRate("12.10 %"), { pct: 12.1 });
  assert.deepEqual(parseRate("Free"), { pct: 0 });
  assert.equal(parseRate(""), null);
  assert.deepEqual(parseRate("96.50 EUR / 1000 kg")!.sp, { amount: 96.5, currency: "EUR", per: "kg", of: 1000 });
  const us = parseRate("0.4¢/kg + 20%")!;
  assert.equal(us.pct, 20); near(us.sp!.amount, 0.004, 1e-9);
  const max = parseRate("8.00 % + 42.00 EUR / 100 kg MAX 18.00 %")!;
  assert.equal(max.capPct, 18);
  near(rateAmount(max, { value: 1000, currency: "EUR", rates, tons: 1 }).amount, 180);
  const min = parseRate("10 % но не менее 0,5 EUR/кг")!;
  assert.equal(min.mode, "min");
  near(rateAmount(min, { value: 1000, currency: "EUR", rates, tons: 1 }).amount, 500);
  assert.equal(rateText(parseRate("96.50 EUR / 1000 kg")!), "96.5 EUR/t");
  assert.equal(rateAmount(parseRate("5 EUR / hl")!, { value: 1, currency: "EUR", rates }).exact, false);
});

test("Russian customs fee by decree 1638", () => {
  const fee = (rub: number, o: Partial<SheetInput> = {}) => line(costSheet(input({ goods: rub, currency: "RUB", freight: null, ...o })), "import.fee")!.amount;
  for (const [v, f] of [[200_000, 1231], [200_001, 2462], [5_500_000, 21_344], [5_600_000, 49_240], [10_000_000, 49_240], [10_000_001, 73_860]]) assert.equal(fee(v), f);
  near(fee(1_000_000, { dest: "KZ" }), (25_950 / 500) * 80);
  near(fee(1_000_000, { dest: "BY" }), (50 / 3.2) * 80);
  near(fee(1_000_000, { dest: "BY", now: new Date("2027-02-01") }), (135 / 3.2) * 80);
  near(fee(1_000_000, { dest: "BY", hs: "720800", now: new Date("2030-01-01") }), (110 / 3.2) * 80);
});

test("US: duty on the FOB value, MPF limits, HMF, 232, 301, column 2", () => {
  const s = costSheet(input({ origin: "TR", dest: "US", hs: "841300", duty: dutyFor("US", "TR", "841300", wits("841300", 3)) }));
  near(line(s, "import.duty")!.amount, 3000); // not on 105 000
  near(line(s, "import.labour")!.amount, 12_500);
  near(line(s, "import.fee")!.amount, 346.4);
  near(line(s, "import.hmf")!.amount, 125);
  assert.ok(line(s, "import.isf") && line(s, "import.bond"));
  near(line(costSheet(input({ dest: "US", goods: 1_000_000 })), "import.fee")!.amount, 670.86);
  near(line(costSheet(input({ dest: "US", goods: 1000 })), "import.fee")!.amount, 34.58);
  // steel: 232 instead of the country duty
  const steel = dutyFor("US", "TR", "720837", wits("720837", 0)).extras!;
  assert.deepEqual(steel.map((e) => [e.kind, e.rate?.pct]), [["us232", 50]]);
  // the EU rate is a ceiling with the general duty inside
  assert.equal(dutyFor("US", "DE", "841300", wits("841300", 3)).extras![0].rate!.pct, 7);
  assert.equal(dutyFor("US", "DE", "841300", wits("841300", 12)).extras!.length, 0);
  // goods exempt from the country duty: for everyone (urea), for Malaysia only (palm oil), listed only in part (beans)
  const labour = (from: string, hs: string) => dutyFor("US", from, hs, wits(hs, 0)).extras!.find((e) => e.kind === "usLabour")?.rate?.pct;
  assert.deepEqual([labour("RU", "310210"), labour("DE", "270900"), labour("CN", "090111"), labour("RU", "071310")], [undefined, undefined, undefined, 12.5]);
  assert.deepEqual([labour("MY", "151190"), labour("TR", "151190")], [undefined, 12.5]);
  // Russia: WITS has the general rate only, column 2 is unknown
  assert.equal(dutyFor("US", "RU", "841300", wits("841300", 3)).dutyPct, null);
  const rows = [
    { htsno: "8413.00", general: "", special: "", other: "" },
    { htsno: "8413.00.10", general: "2.5%", special: "Free (AU,S,KR)", other: "35%", footnotes: [{ value: "See 9903.88.03." }] },
    { htsno: "8413.00.10.40", general: "", other: "", footnotes: null },
  ];
  const live: TariffData = { ...wits("841300", 3)!, live: [{ hs: "841300", asOf: "2026-12-22", leaves: parseHts("841300", rows) }] };
  assert.equal(dutyFor("US", "RU", "841300", live).dutyPct, 35);
  // the 35% rate for Russian goods replaces column 2, Belarus keeps column 2
  const flat: TariffData = { ...live, live: [{ ...live.live![0], leaves: parseHts("841300", [rows[0], { ...rows[1], other: "30%", footnotes: [{ value: "See 9903.90.08." }] }]) }] };
  assert.deepEqual([dutyFor("US", "RU", "841300", flat).dutyPct, dutyFor("US", "BY", "841300", flat).dutyPct], [35, 30]);
  const cn = dutyFor("US", "CN", "841300", live);
  assert.deepEqual([cn.dutyPct, cn.asOf, ...cn.extras!.map((e) => e.rate?.pct)], [2.5, "2026-12-22", 25, 12.5]);
  assert.equal(dutyFor("US", "MX", "841300", live).prefPct, 0);
  // a duty given by hand keeps its rate, the additional duties are worked out
  const given = { importer: "US", exporter: "RU", union: null, dutyPct: 20, specific: false, vatPct: 0, status: "ok" } as Duty;
  const g = costSheet(input({ origin: "RU", dest: "US", duty: given }));
  near(line(g, "import.duty")!.amount, 20_000);
  near(line(g, "import.labour")!.amount, 12_500);
});

const area = (id: string) => ({ data: { id, type: "geographical_area" } });
const measure = (id: string, type: string, geo: string, add?: string, ex: string[] = []) => ({
  id, type: "measure", attributes: { import: true },
  relationships: { measure_type: { data: { id: type, type: "measure_type" } }, geographical_area: area(geo), duty_expression: { data: { id: `${id}-d`, type: "duty_expression" } }, additional_code: { data: add ? { id: add, type: "additional_code" } : null }, excluded_countries: { data: ex.map((e) => ({ id: e, type: "geographical_area" })) } },
});
const expr = (id: string, base: string) => ({ id: `${id}-d`, type: "duty_expression", attributes: { base } });
const steelEU = parseCommodity("7208370010", { included: [
  measure("1", "103", "1011"), expr("1", "0.00 %"),
  measure("2", "696", "1011", undefined, ["NO"]), expr("2", "50.00 %"),
  measure("3", "552", "RU", "r"), expr("3", "96.50 EUR / 1000 kg"), { id: "r", type: "additional_code", attributes: { code: "C999" } },
  measure("4", "552", "VN", "a"), expr("4", "NIHIL"), { id: "a", type: "additional_code", attributes: { code: "89MD" } },
  measure("5", "552", "VN", "b"), expr("5", "12.10 %"), { id: "b", type: "additional_code", attributes: { code: "8999" } },
  measure("6", "142", "2005"), expr("6", "0.00 %"),
  measure("7", "277", "BY"),
] }, new Map([["2005", ["IN", "ID"]]]))!;
const eu = (leaves = [steelEU]): TariffData => ({ year: 2023, status: "OK", lines: [], live: [{ hs: "720837", asOf: "2026-12-22", leaves }] });

test("EU tariff: anti-dumping by origin, over-quota apart, ban", () => {
  const vn = dutyFor("DE", "VN", "720837", eu());
  assert.deepEqual(vn.extras!.map((e) => [e.kind, e.rate!.pct, e.counted]), [["antidumping", 12.1, true], ["overQuota", 50, false]]);
  const s = costSheet(input({ origin: "VN", dest: "DE", hs: "720837", duty: vn }));
  // Price + sea freight (3 750 of 5 000: the road from the port is inside the country) + insurance.
  const base = 103_750 + line(s, "insurance")!.amount!;
  near(line(s, "import.duty.antidumping")!.amount, base * 0.121);
  assert.equal(line(s, "import.duty.overQuota")!.optional, true);
  near(s.vat, (base + base * 0.121) * 0.19);
  const ru = costSheet(input({ origin: "RU", dest: "DE", hs: "720837", duty: dutyFor("DE", "RU", "720837", eu()) }));
  near(line(ru, "import.duty.antidumping")!.amount, (96.5 * 20) / 0.9);
  assert.equal(dutyFor("DE", "BY", "720837", eu()).banned, true);
  assert.equal(dutyFor("DE", "NO", "720837", eu()).extras!.length, 0);
  // applies to one of two codes: a warning, not a sum
  const other = parseCommodity("7208370090", { included: [measure("1", "103", "1011"), expr("1", "0.00 %")] }, new Map())!;
  assert.equal(dutyFor("DE", "VN", "720837", eu([steelEU, other])).extras!.find((e) => e.kind === "antidumping")!.counted, false);
});

test("UK steel: quota rate, own rate of an origin, average of specific rates", () => {
  const uk = parseCommodity("7208100000", { included: [
    measure("1", "103", "1011"), expr("1", "50.00 %"), measure("2", "103", "1080"), expr("2", "0.00 %"),
    measure("3", "122", "KR"), expr("3", "0.00 %"), measure("4", "122", "1013"), expr("4", "0.00 %"),
  ] }, new Map([["1080", ["UA"]], ["1013", ["DE"]]]))!;
  const data: TariffData = { year: null, status: "NODATA", lines: [], live: [{ hs: "720810", asOf: "2026-12-22", leaves: [uk] }] };
  assert.deepEqual(["KR", "UA", "BR"].map((c) => { const d = dutyFor("GB", c, "720810", data); return [d.dutyPct, d.quotaPct]; }), [[50, 0], [0, undefined], [50, undefined]]);
  const leaf = (code: string, r: string) => parseCommodity(code, { included: [measure("1", "103", "1011"), expr("1", r)] }, new Map())!;
  const two: TariffData = { year: null, status: "NODATA", lines: [], live: [{ hs: "0207", asOf: "x", leaves: [leaf("0207110000", "30.00 EUR / 100 kg"), leaf("0207120000", "10.00 %")] }] };
  assert.equal(rateText(dutyFor("DE", "BR", "0207", two).rate!), "5% + 15 EUR/100 kg");
});

test("heading: one code per subheading first", () => {
  const c = (id: string, leaf = true) => ({ id, type: "commodity", attributes: { goods_nomenclature_item_id: id, leaf } });
  const h = { data: { id: "x", type: "heading", attributes: { declarable: false } }, included: [c("7208370010"), c("7208370090"), c("7208380010"), c("7208380000", false)] };
  assert.deepEqual(pickLeaves("7208", h), ["7208370010", "7208380010", "7208370090"]);
  assert.deepEqual(pickLeaves("0501", { data: { id: "x", type: "heading", attributes: { declarable: true } }, included: [] }), ["0501000000"]);
});

test("EAEU file", () => {
  const { leaves, errors } = parseTariffCsv("code;rate;kind;origins\n8413 00 000 0;5\n8413000000;20%;antidumping;CN\nbad;x");
  assert.equal(errors.length, 1);
  const d = dutyFor("RU", "CN", "8413000000", { year: null, status: "NODATA", lines: [], live: [{ hs: "841300", asOf: "2026-12-22", leaves }] });
  assert.deepEqual([d.dutyPct, d.extras![0].rate!.pct, d.extras![0].counted], [5, 20, true]);
});

test("possible costs are listed, not summed", () => {
  const s = costSheet(input({}));
  const sum = s.lines.filter((l) => l.payer === "buyer" && l.amount != null && !l.optional && !l.info).reduce((a, l) => a + l.amount!, 0);
  near(s.buyerExtra, sum, 0.05);
  assert.ok(s.lines.filter((l) => l.possible).length > 15);
  assert.ok(s.lines.every((l) => !l.possible || l.optional || l.info || l.amount == null));
  assert.equal(new Set(s.lines.map((l) => `${l.id}|${l.payer}`)).size, s.lines.length);
  assert.ok(line(s, "wh.unload"));
  // SPOT: only the money tied up
  const kz = costSheet(input({ origin: "KZ", dest: "RU", freight: { total: 2000, legs: [{ mode: "ROAD", rub: 1, days: 3 }], days: 3 } }));
  near(line(kz, "levy.spot")!.amount, (102_000 * 0.22 * 7 * 30) / 365 / 100);
  assert.equal(line(kz, "import.duty"), undefined);
  // CBAM needs a known default value and more than 50 t
  const cn = costSheet(input({ dest: "DE", hs: "720839", tons: 100 }));
  near(line(cn, "levy.cbam")!.amount, (2.156 * 100 * 82.32) / 0.9, 0.1);
  assert.ok(line(costSheet(input({ dest: "DE", hs: "720839" })), "levy.cbamSmall"));
});

test("partner prices replace estimates", () => {
  const k = { countries: ["RU"], currencies: ["RUB", "USD"], city: (_c: string, n: string) => (n === "spb" ? "spb" : null) };
  const { rows, errors } = readPartnerCsv("kind;country\nBROKER;RU;;;SHIPMENT;16000;RUB\nBROKER;RU;;85;SHIPMENT;1;RUB\nPORT_HANDLING;RU;spb;;TEU;24000;RUB\nBROKER;XX;;;SHIPMENT;1;RUB\nBROKER;RU;;;TEU;1;RUB\nBROKER;RU;;;SHIPMENT;5;RUB;;2020-01-01", k);
  assert.deepEqual(errors, ["5: country", "6: unit"]);
  const s = costSheet(input({ partners: rows.map((r) => ({ ...r, partner: "Порт" })) }));
  near(line(s, "import.broker")!.amount, 200);
  assert.equal(line(s, "import.broker")!.partner, "Порт");
  near(line(s, "port.handling")!.amount, 300);
  // half of the sea leg's transshipment leaves the freight: 5000 × 300/400 = 3750, minus 3750 × 30/300 / 2
  near(line(s, "freight.main")!.amount, 3750 - 187.5);
});

test("customs value: only what the buyer pays up to the border is added to the price", () => {
  const duty = dutyFor("DE", "VN", "720837", eu());
  const value = (incoterm: string) => line(costSheet(input({ origin: "VN", dest: "DE", hs: "720837", duty, incoterm })), "import.duty.antidumping")!.amount! / 0.121;
  const insurance = line(costSheet(input({ origin: "VN", dest: "DE", hs: "720837", duty, incoterm: "CFR" })), "insurance")!.amount!;
  near(value("CFR"), 100_000 + insurance, 0.1); // the freight is in the price
  near(value("CIF"), 100_000, 0.1); // the insurance too
  near(value("DAP"), 100_000, 0.1);
});

test("insurance: the minimum premium is named", () => {
  const s = costSheet(input({ goods: 2690, freight: { total: 46, legs: [{ mode: "ROAD", rub: 4600, days: 2 }], days: 2 } }));
  assert.equal(line(s, "insurance"), undefined);
  assert.equal(line(s, "insurance.min")!.amount, 50);
});
