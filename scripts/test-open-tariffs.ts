/** Readers of the official tariffs (src/lib/open-tariffs) on small samples of the real files: npm run test:costs */
import assert from "node:assert/strict";
import { test } from "node:test";
import { dutyFor, type TariffData } from "../src/lib/duties";
import { costSheet } from "../src/lib/landed-cost";
import { fingerprint, robotsAllow } from "../src/lib/open-sources";
import { checkLeaves } from "../src/lib/open-tariffs";
import { parseCa } from "../src/lib/open-tariffs/america";
import { eaeuRate, parseChapter, parseNote, parseNotes, type Item } from "../src/lib/open-tariffs/eaeu";
import { addExtra, kzRates, listUrl, nearest, parseActions, parseList, prefRates } from "../src/lib/open-tariffs/eaeu-lists";
import { getText } from "../src/lib/open-tariffs/net";
import { parseAu, parseJp, parseNo, parseTr, parseTrSheet } from "../src/lib/open-tariffs/world";
import type { Leaf } from "../src/lib/tariff-live";

const data = (leaves: Leaf[]): TariffData => ({ year: null, status: "NODATA", lines: [], live: [{ hs: leaves[0].code.slice(0, 6), asOf: "2026-12-22", leaves }] });
const at = (y: number, ...cells: [number, string, number?][]): Item[] => cells.map(([x, s, h = 13]) => ({ page: 1, x, y, h, s }));

test("EAEU: rates as the tariff writes them", () => {
  assert.deepEqual(eaeuRate("6,5"), { pct: 6.5 });
  assert.deepEqual(eaeuRate("1,75 евро за 1 кг"), { pct: 0, sp: { amount: 1.75, currency: "EUR", per: "kg", of: 1 }, mode: "add" });
  assert.deepEqual(eaeuRate("15, но не менее 0,09 евро за 1 кг"), { pct: 15, sp: { amount: 0.09, currency: "EUR", per: "kg", of: 1 }, mode: "min" });
  assert.deepEqual(eaeuRate("250 долларов США за 1000 кг"), { pct: 0, sp: { amount: 250, currency: "USD", per: "kg", of: 1000 }, mode: "add" });
  assert.equal(eaeuRate("1 евро за 1 см3 объема двигателя")?.unread, true);
});

test("EAEU: temporary rates by date, rates for Russia only, split numbers and margin marks", () => {
  const notes = parseNotes([
    ...at(700, [187, "Ставка ввозной таможенной пошлины в размере 0 (ноль) % от таможенной"]), ...at(692, [90, "126С)"]),
    ...at(684, [187, "стоимости применяется с даты вступления в силу Решения от 1 мая 2026 г. № 1 по 31.08.2028 включительно."]),
    ...at(640, [187, "Ставка ввозной таможенной пошлины в размере 5 % от таможенной"]), ...at(632, [90, "9С)"]),
    ...at(624, [187, "стоимости применяется в отношении товаров, ввозимых в Российскую Федерацию."]),
  ]);
  assert.deepEqual(notes.get("126"), [{ rate: { pct: 0 }, to: "2028-08-31" }]);
  assert.deepEqual(notes.get("9"), [{ rate: { pct: 5 }, ru: true }]);
  const page = [
    ...at(456, [489, "126С)", 8.5]), ...at(452, [99, "2602 00 000 0"], [187, "Руды марганцевые"], [483, "5"]),
    ...at(400, [87, "+"], [99, "3208 20 900 1"], [187, "прочие"], [481, "1"], [488, "0"]), ...at(404, [495, "9С)", 8.5]),
    ...at(300, [108, "3. В подсубпозицию 6116 10 800 0 включаются перчатки"]),
  ];
  const { leaves, bad } = parseChapter(page, notes, "2026-12-22");
  assert.deepEqual(bad, []);
  assert.deepEqual(leaves.map((l) => l.code), ["2602000000", "3208209001"]);
  assert.equal(leaves[0].m[0].r.pct, 0);
  assert.equal(parseChapter(page, notes, "2029-01-01").leaves[0].m[0].r.pct, 5);
  assert.equal(dutyFor("RU", "CN", "3208209001", data([leaves[1]])).dutyPct, 5);
  assert.equal(dutyFor("KZ", "CN", "3208209001", data([leaves[1]])).dutyPct, 10);
  assert.deepEqual(parseNote("Примечание утратило силу."), []);
});

test("EAEU: Kazakhstan's own rates with footnotes on dates", () => {
  const head = at(760, [441, "Ставка ввозной", 14]);
  const list = [
    ...head, ...at(634, [104, "9616 10 100 0", 14], [192, "– – распылители", 14], [478, "10", 14]), ...at(638, [492, "3", 9]),
    ...at(600, [104, "9616 10 900 0", 14], [192, "– – насадки", 14], [476, "5", 14]), ...at(604, [490, "22", 9]),
    ...at(570, [104, "2204 21 110 0", 14], [192, "Эльзас", 14], [450, "13 или 0,5 евро", 14]), ...at(554, [440, "за 1 л в зависимости,", 14]), ...at(538, [470, "что ниже", 14]),
    ...at(500, [200, "_____________", 14]), ...at(480, [100, "3", 9]), ...at(470, [110, "Ставка ввозной таможенной пошлины применяется с 1 апреля 2023 г.", 14]),
    ...at(450, [100, "22", 9]), ...at(440, [110, "Ставка ввозной таможенной пошлины Единого таможенного тарифа", 14]), ...at(424, [110, "Евразийского экономического союза применяется с 1 марта 2027 г.", 14]),
  ];
  const now = kzRates(list, "2026-12-22");
  assert.deepEqual(now.bad, []);
  assert.deepEqual([...now.rates], [["9616101000", { pct: 10 }], ["9616109000", { pct: 5 }], ["2204211100", { pct: 13, unread: true }]]);
  assert.equal(kzRates(list, "2027-03-01").rates.has("9616109000"), false); // the common tariff again
  assert.equal(kzRates(list, "2023-01-01").rates.has("9616101000"), false); // not yet
  const [leaf] = addExtra([{ code: "9616101000", m: [{ k: "mfn", o: ["*"], r: { pct: 12 } }] }], { kz: now.rates, prefs: [] });
  assert.equal(dutyFor("KZ", "CN", "9616101000", data([leaf])).dutyPct, 10);
  assert.equal(dutyFor("RU", "CN", "9616101000", data([leaf])).dutyPct, 12);
});

test("EAEU: rates of trade agreements, the column of the year, goods outside the list", () => {
  const years = [...at(500, [363, "на 2026", 12], [420, "на 2027", 12], [764, "на 2033", 12]), ...at(400, [46, "7208 51 200 1", 12], [139, "лист", 12], [380, "4,4", 12], [436, "3,8", 12], [775, "0", 12])];
  assert.deepEqual([2026, 2027, 2040].map((y) => parseList(years, 135, y)[0].text), ["4,4", "3,8", "0"]);
  const vn = prefRates([{ code: "0201", text: "ставка ЕТТ", refs: [] }, { code: "640399", text: "7,5", refs: [] }, { code: "0402", text: "скидка 25 % от ставки ЕТТ", refs: [] }], "VN").rates;
  assert.equal(nearest(vn, "0201100001"), "common");
  const line = (code: string) => addExtra([{ code, m: [{ k: "mfn", o: ["*"], r: { pct: 10 } }] }], { prefs: [{ country: "VN", rest0: true, rates: vn }] });
  const duty = (code: string) => dutyFor("RU", "VN", code, data(line(code)));
  assert.equal(duty("7208512001").prefPct, 0); // not in the list: free
  assert.equal(duty("6403991100").prefPct, 7.5);
  assert.equal(duty("0402101100").prefPct, 7.5);
  assert.equal(duty("0201100001").prefPct, undefined); // the agreement gives nothing
  assert.equal(duty("0201100001").fta, undefined);
});

test("EAEU: register of anti-dumping measures, the rate of other producers, whole and wide codes", () => {
  const act = (n: string, countries: string[], tnved: string[], text: string, enddate = "2030-01-01T00:00:00Z", startdate = "2020-01-01T00:00:00Z") => ({ investigationnumber: n, investigationtype: "AD", actual: true, startdate, enddate, exportingcountrycode: countries, tnved, actiondescription: text });
  const { defence, bad } = parseActions([
    act("1", ["UA", "CN"], ["7210 49 000 1"], "<p>А. Антидемпинговая пошлина для проката из Китайской Народной Республики:</p><p>– для A Co., Ltd. — 12,69&nbsp;%;</p><p>– для прочих производителей — 17,00 %.</p><p>Б. Антидемпинговая пошлина для проката, происходящего из Украины:</p><p>– для прочих производителей — 23,90 %.</p><p>В. Ценовые обязательства компаний: A.</p>"),
    act("2", ["CN", "MY"], ["7304"], "в размере 29,39 % от таможенной стоимости"),
    act("3", ["CN"], ["7210 49 000 1"], "50 %", "2025-01-01T00:00:00Z"),
    act("4", ["CN"], ["7210 49 000 1"], "60 %", undefined, "2027-01-14T00:00:00Z"),
  ], "2026-12-22");
  assert.deepEqual(bad, []);
  assert.deepEqual(defence.map((d) => [d.id, d.m.o[0], d.m.r.pct, !!d.m.part]), [["1", "UA", 23.9, false], ["1", "CN", 17, false], ["2", "CN", 29.39, true], ["2", "MY", 29.39, true]]);
  const leaves = addExtra([{ code: "7210490001", m: [{ k: "mfn", o: ["*"], r: { pct: 5 } }] }], { prefs: [], defence });
  assert.deepEqual(dutyFor("RU", "CN", "7210490001", data(leaves)).extras, [{ kind: "antidumping", rate: { pct: 17 }, counted: true }]);
  const pipe = addExtra([{ code: "7304410005", m: [{ k: "mfn", o: ["*"], r: { pct: 5 } }] }], { prefs: [], defence });
  assert.deepEqual(dutyFor("KZ", "MY", "7304410005", data(pipe)).extras, [{ kind: "antidumping", rate: { pct: 29.39 }, counted: false }]);
  const tr = dutyFor("RU", "TR", "7210490001", data(leaves));
  assert.deepEqual([tr.extras, tr.defence], [[], true]);
});

test("EAEU: the newest list on the page, the known one when the page is closed", async () => {
  const net = (html: string | null) => ({ fetch: (async () => (html == null ? new Response("", { status: 403 }) : new Response(html))) as typeof fetch });
  const page = "https://eec.eaeunion.org/comission/department/catr/ttr/iran-pref.php";
  assert.match(await listUrl(net('<a href="/x/решение 1.pdf"><a href="/x/перечень ИРАН на 01-07-2026.pdf"><a href="/x/перечень ИРАН на 01-02-2027.pdf">'), page, "k.pdf"), /01-02-2027\.pdf$/);
  assert.match(await listUrl(net(null), page, "Preferences/k.pdf"), /ttr\/Preferences\/k\.pdf$/);
});

test("a download that breaks in the middle is read again", async () => {
  let n = 0;
  const broken = () => new Response(new ReadableStream({ start: (c) => c.error(new Error("terminated")) }));
  assert.equal(await getText({ fetch: (async () => (n++ ? new Response("whole") : broken())) as typeof fetch }, "https://x.test/"), "whole");
  assert.equal(n, 2);
});

test("Canada: general tariff for Russia, agreements by column, Canadian dollars", () => {
  const head = { A: "TARIFF", L: "MFN", M: "GT", R: "CEUT", S: "UKT" };
  const leaves = parseCa([head, { A: "6109.10.00", L: "18%", M: "35%", R: "Free", S: "N/A" }, { A: "0406.90.11", L: "3.32¢/kg", M: "", R: "Free" }]);
  assert.equal(dutyFor("CA", "RU", "610910", data([leaves[0]])).dutyPct, 35);
  assert.equal(dutyFor("CA", "DE", "610910", data([leaves[0]])).prefPct, 0);
  assert.equal(dutyFor("CA", "CN", "610910", data([leaves[0]])).dutyPct, 18);
  assert.equal(leaves[1].m[0].r.sp?.currency, "CAD");
});

test("Norway: group rates by the dates of the group and of the rate", () => {
  const s = (v: string, e = "P", from = "2020-01-01", to = "") => [{ satsVerdi: v, satsEnhet: e, fomdato: from, tomdato: to }];
  const leaves = parseNo({ varer: [{ id: "61091000", avtalesatser: [{ landgruppe: "TALL", sats: s("10,70") }, { landgruppe: "TEF", sats: s("0,00") }, { landgruppe: "TRB", sats: s("999999,99") }, { landgruppe: "TOLD", sats: null }] }] },
    { medlemsland: [{ landkode: "DE", landgrupper: [{ landgruppekode: "TEF", fomdato: "2000-01-01", tomdato: "" }] }, { landkode: "GB", landgrupper: [{ landgruppekode: "TEF", fomdato: "2000-01-01", tomdato: "2020-12-31" }] }] }, "2026-12-22");
  assert.deepEqual(leaves, [{ code: "61091000", m: [{ k: "mfn", o: ["*"], r: { pct: 10.7 } }, { k: "pref", o: ["DE"], r: { pct: 0 } }] }]);
});

test("Japan: temporary rate first, no WTO rate for Russia", () => {
  const row = (...c: string[]) => `<tr>${[...c, ...Array(33 - c.length).fill("")].map((x) => `<td>${x}</td>`).join("")}</tr>`;
  const leaves = parseJp(row("7208.10") + row("", "010", "x", "3.9%", "", "Free") + row("0201.30") + row("", "010", "x", "50%", "38.5%", "(50%)") + row("", "090", "x", "8.5% or 5.1 yen/kg, whichever is the greater"));
  assert.deepEqual(leaves.map((l) => l.code), ["720810010", "020130010", "020130090"]);
  assert.equal(dutyFor("JP", "CN", "720810", data([leaves[0]])).dutyPct, 0);
  assert.equal(dutyFor("JP", "RU", "720810", data([leaves[0]])).dutyPct, 3.9);
  assert.equal(leaves[1].m[0].r.pct, 38.5);
  assert.deepEqual(leaves[2].m[0].r, { pct: 8.5, sp: { amount: 5.1, currency: "JPY", per: "kg", of: 1 }, mode: "min" });
});

test("Australia: general rate out of the list of schemes, 35% on Russian goods, agreements as a hint", () => {
  const leaves = parseAu(`<tr><th scope="row">7201.10.00</th><td>01</td><td>t</td><td>Pig iron</td><td>5%&#160;<br> DCS&#58;4%<br>DCT&#58;5%</td></tr>`, "2026-12-22");
  const ru = dutyFor("AU", "RU", "720110", data(leaves));
  assert.equal(ru.dutyPct, 5);
  assert.equal(ru.extras?.[0].rate?.pct, 35);
  assert.equal(dutyFor("AU", "CN", "720110", data(leaves)).fta, true);
});

test("Turkey: columns by number and by name, codes without the leading zero", () => {
  const rows: Record<string, string>[] = [{ A: "GTİP", B: "DİPNOT", C: "GÜMRÜK VERGİSİ ORANI" }, { C: "1", D: "2", E: "3", F: "GTS ÜLKELERİ", I: "7" }, { F: "4", G: "5", H: "6" }, { A: "7208.10.00.10.00", C: "0", D: "0", E: "15", F: "15", G: "15", H: "12", I: "15(1)" }];
  const [x] = parseTrSheet(rows);
  assert.equal(x.code, "720810001000");
  assert.equal(x.cells.find((c) => c.o[0] === "*")?.r?.pct, 15);
  assert.equal(x.cells.find((c) => c.o.includes("KG"))?.r?.pct, 12);
  const [y] = parseTrSheet([{ A: "GTİP" }, { C: "AB, BK", D: "G.KORE", E: "DÜ", F: "AB, BK" }, { A: "40690010000", C: "138", D: "140", E: "140", F: "7" }]);
  assert.equal(y.code, "040690010000");
  assert.equal(y.cells.find((c) => c.o.includes("GB"))?.r?.pct, 138);
  assert.deepEqual(parseTr([], []), []);
});

test("a source that suddenly gets short does not replace the tariff", () => {
  assert.throws(() => checkLeaves([{ code: "7208100000", m: [] }], 0));
  const full = Array.from({ length: 96 * 50 }, (_, i) => ({ code: String((i % 96) + 1).padStart(2, "0") + String(i).padStart(8, "0"), m: [] }));
  checkLeaves(full, 5000);
  assert.throws(() => checkLeaves(full, 13_000));
});

test("registry: robots.txt and what counts as a change", () => {
  const txt = "User-agent: *\nDisallow: /private\nAllow: /private/open\nDisallow: /*.php$\n\nUser-agent: Bad\nDisallow: /";
  assert.equal(robotsAllow(txt, "/tariff"), true);
  assert.equal(robotsAllow(txt, "/private/x"), false);
  assert.equal(robotsAllow(txt, "/private/open/1"), true);
  assert.equal(robotsAllow(txt, "/a/b.php"), false);
  assert.equal(robotsAllow("User-agent: ymy-tariff-reader\nDisallow: /\nUser-agent: *\nAllow: /", "/x"), false);
  const page = (d: string, f: string) => fingerprint(Buffer.from(`<p>${d}</p><a href="/t/${f}">Tariff</a>`), "text/html");
  assert.equal(page("22.12.2026", "a.pdf"), page("news", "a.pdf"));
  assert.notEqual(page("x", "a.pdf"), page("x", "b.pdf"));
});

test("official tariffs without trade defence duties keep the warning about them", () => {
  const tariff = data([{ code: "72083700", m: [{ k: "mfn", o: ["*"], r: { pct: 10.8 } }] }]);
  const sheet = (dest: string) => costSheet({ goods: 100_000, currency: "USD", rates: { USD: 1, RUB: 80, EUR: 0.9 }, incoterm: "FOB", origin: "CN", dest, hs: "720837", qty: 100, unit: "t", tons: 100, now: new Date("2026-12-22"), duty: dutyFor(dest, "CN", "720837", tariff) } as Parameters<typeof costSheet>[0]);
  assert.ok(sheet("BR").lines.some((l) => l.id === "import.antidumping"));
  assert.ok(!sheet("DE").lines.some((l) => l.id === "import.antidumping"));
});
