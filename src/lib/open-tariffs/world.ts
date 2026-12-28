/** Norway, Japan, Australia and Turkey: official tariffs in JSON, HTML pages and Excel lists. */
import { createHash } from "node:crypto";
import type { Leaf, Measure } from "../tariff-live";
import { parseRate, type Rate } from "../tariff-rate";
import { sheetNames, sheetRows, unzip } from "../xlsx";
import { EU } from "../eu";
import { ASEAN, CPTPP, EFTA, LDC, cellText, digits, get, getBytes, getText, pct, prefs, type FeedResult, type Net } from "./net";

/** Runs a job per item, a few at a time: sources are government sites, no need to hurry. */
async function each<T, R>(items: T[], n: number, job: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) { const i = next++; out[i] = await job(items[i]); } }));
  return out;
}
const chapters = Array.from({ length: 97 }, (_, i) => i + 1).filter((c) => c !== 77);

// ---------- Norway ----------
export const NO_PAGE = "https://data.toll.no/dataset/6243277c-891e-4088-be79-0456d589d033";
const NO_RATES = "https://data.toll.no/dataset/6243277c-891e-4088-be79-0456d589d033/resource/876e3a41-7a9c-438a-8592-137547a9263c/download/tollavgiftssats.json";
const NO_MEMBERS = "https://data.toll.no/dataset/08fea877-30ee-4efd-b4df-3d404b3dfda0/resource/8e09e0f0-3728-40ce-bd3f-b87c3ca694cd/download/medlemsland.json";
type NoSats = { satsVerdi: string; satsEnhet: string; fomdato: string; tomdato: string };
type NoRates = { varer: { id: string; avtalesatser: { landgruppe: string; sats: NoSats[] | null }[] | null }[] };
type NoMembers = { medlemsland: { landkode: string; landgrupper: { landgruppekode: string; fomdato: string; tomdato: string }[] | null }[] };

export function parseNo(data: NoRates, members: NoMembers, today: string): Leaf[] {
  const active = (x: { fomdato: string; tomdato: string }) => x.fomdato <= today && (!x.tomdato || x.tomdato >= today);
  const groups = new Map<string, string[]>();
  for (const c of members.medlemsland) for (const g of c.landgrupper ?? []) if (active(g) && /^[A-Z]{2}$/.test(c.landkode)) groups.set(g.landgruppekode, [...(groups.get(g.landgruppekode) ?? []), c.landkode]);
  const rate = (list: NoSats[] | null): Rate | null => {
    const s = (list ?? []).filter(active).sort((a, b) => b.fomdato.localeCompare(a.fomdato))[0];
    const v = s ? Number(s.satsVerdi.replace(",", ".")) : NaN;
    if (!s || !Number.isFinite(v) || v > 99999) return null;
    if (!v || s.satsEnhet === "P") return { pct: v };
    if (s.satsEnhet === "K" || s.satsEnhet === "S") return { pct: 0, sp: { amount: v, currency: "NOK", per: s.satsEnhet === "K" ? "kg" : "piece", of: 1 }, mode: "add" };
    return { pct: 0, unread: true };
  };
  const out: Leaf[] = [];
  for (const v of data.varer) {
    if (!/^\d{8}$/.test(v.id) || v.id < "01" || v.id >= "98") continue;
    const by = new Map((v.avtalesatser ?? []).map((a) => [a.landgruppe, rate(a.sats)]));
    const mfn = by.get("TALL"), russia = by.get("TRB");
    if (!mfn) continue;
    const m: Measure[] = [{ k: "mfn", o: ["*"], r: mfn }];
    if (russia) m.push({ k: "mfn", o: ["RU", "BY"], r: russia });
    m.push(...prefs([...by].filter(([g]) => g !== "TALL" && g !== "TRB").map(([g, r]) => ({ o: (groups.get(g) ?? []).filter((c) => c !== "RU" && c !== "BY"), r })), mfn));
    out.push({ code: v.id, m });
  }
  return out;
}
export async function loadNo(net: Net, previous?: string | null): Promise<FeedResult> {
  // The file is large (45 MB): its date tells whether it has changed.
  const res = await get(net, NO_RATES);
  const version = `${res.headers.get("last-modified") ?? new Date().toISOString().slice(0, 10)}`;
  if (version === previous) { await res.body?.cancel(); return { version, leaves: null }; }
  const members = JSON.parse(await getText(net, NO_MEMBERS)) as NoMembers;
  return { version, leaves: parseNo((await res.json()) as NoRates, members, new Date().toISOString().slice(0, 10)) };
}

// ---------- Japan ----------
export const JP_PAGE = "https://www.customs.go.jp/english/tariff/";
/** Columns after General, Temporary, WTO, GSP. The GSP is left out: its list is by country and good. */
const JP_COLUMNS = [LDC, ["SG"], ["MX"], ["MY"], ["CL"], ["TH"], ["ID"], ["BN"], ASEAN, ["PH"], ["CH"], ["VN"], ["IN"], ["PE"], ["AU"], ["MN"], CPTPP.filter((c) => c !== "JP"), EU, ["GB"], [...ASEAN, "AU", "NZ"], ["CN"], ["KR"], ["US"]];
/** "*4.2%", "Free", "(5.3%)": brackets mean the rate is not in use now. */
function jpRate(text: string): { r: Rate; idle: boolean } | null {
  let t = text.normalize("NFKC").replace(/\s+/g, " ").trim().replace(/^[*●\s]+/, "");
  if (!t) return null;
  const idle = /^\(.*\)$/.test(t) && !t.includes("〜") && !t.includes("~");
  if (idle) t = t.slice(1, -1);
  // "9.6%〜(12%)": the rate depends on the season or on the line below; the first one, marked as not exact.
  const [first, ...more] = t.split(/[〜~]/);
  t = first.replace(/[()]/g, "").replace(/(\d),(\d{3})\b/g, "$1$2").trim();
  const greater = /or (.*?)[, ]+whichever is the greater/i.exec(t);
  if (greater) t = t.replace(greater[0], `not less than ${greater[1]}`);
  const r = /^free$/i.test(t) ? { pct: 0 } : parseRate(t);
  return r && { r: more.length ? { ...r, unread: true } : r, idle };
}
export function parseJp(html: string): Leaf[] {
  const out: Leaf[] = [];
  let hs = "";
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const c = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((x) => cellText(x[1]));
    if (c.length < 29) continue;
    if (/^\d{4}\.\d\d$/.test(c[0])) hs = digits(c[0]); else if (c[0]) hs = "";
    if (!hs || c[0].length === 5) continue;
    const [general, temporary, wto] = [jpRate(c[3]), jpRate(c[4]), jpRate(c[5])];
    if (!general && !wto && !temporary) continue;
    const temp = temporary && !temporary.idle ? temporary.r : null;
    const mfn = temp ?? (wto && !wto.idle ? wto.r : null) ?? general?.r ?? wto!.r;
    // WTO rates are not given to Russian goods since 2022.
    const base = temp ?? general?.r ?? mfn;
    const m: Measure[] = [{ k: "mfn", o: ["*"], r: mfn }];
    if (JSON.stringify(base) !== JSON.stringify(mfn)) m.push({ k: "mfn", o: ["RU", "KP"], r: base });
    m.push(...prefs(JP_COLUMNS.map((o, i) => ({ o, r: jpRate(c[7 + i])?.r ?? null })), mfn));
    out.push({ code: hs + digits(c[1]).padStart(3, "0"), m });
  }
  return out;
}
export async function loadJp(net: Net, previous?: string | null): Promise<FeedResult> {
  const page = await getText(net, JP_PAGE);
  const version = [...page.matchAll(/(\d{4}_\d{1,2}_\d{1,2})\/index/g)].map((m) => m[1]).sort((a, b) => { const k = (s: string) => s.split("_").map((x) => x.padStart(2, "0")).join(""); return k(b).localeCompare(k(a)); })[0];
  if (!version) throw new Error("no tariff on the page");
  if (version === previous) return { version, leaves: null };
  const parts = await each(chapters, 3, async (c) => parseJp(new TextDecoder("shift_jis").decode(await getBytes(net, `${JP_PAGE}${version}/data/e_${String(c).padStart(2, "0")}.htm`))));
  return { version, leaves: parts.flat() };
}

// ---------- Australia ----------
const AU = "https://www.abf.gov.au/importing-exporting-and-manufacturing/tariff-classification/current-tariff/schedule-3";
export const AU_PAGE = AU;
const AU_SECTIONS: [string, number][] = [["i", 5], ["ii", 14], ["iii", 15], ["iv", 24], ["v", 27], ["vi", 38], ["vii", 40], ["viii", 43], ["ix", 46], ["x", 49], ["xi", 63], ["xii", 67], ["xiii", 70], ["xiv", 71], ["xv", 83], ["xvi", 85], ["xvii", 89], ["xviii", 92], ["xix", 93], ["xx", 96], ["xxi", 97]];
/** Additional 35% on Russian and Belarusian goods, ABF notice 2025/25. */
const AU_ADC = { until: "2027-10-24", pct: 35 };

/** "5% DCS:4% DCT:5%": the general rate goes first, then country schemes; "From 1 July 2019: Free" is the step in force. */
function auRate(text: string) {
  const t = text.replace(/\s+/g, " ").split(/From \d+ [A-Z][a-z]+ \d{4} ?:/).pop()!.trim();
  return parseRate(t.split(/ ?\b[A-Z]{2,}(?:\/[A-Z]+)* ?:/)[0].replace(/(\d),(\d{3})/g, "$1$2").trim(), "AUD");
}

export function parseAu(html: string, today: string): Leaf[] {
  const out: Leaf[] = [];
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const c = [...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map((x) => cellText(x[1]));
    if (!/^\d{4}\.\d\d\.\d\d$/.test(c[0] ?? "") || c.length < 5) continue;
    const r = auRate(c[4]);
    if (!r) continue;
    const m: Measure[] = [{ k: "mfn", o: ["*"], r }];
    if (today <= AU_ADC.until) m.push({ k: "additional", o: ["RU", "BY"], r: { pct: AU_ADC.pct } });
    out.push({ code: digits(c[0]), m });
  }
  return out;
}
export async function loadAu(net: Net): Promise<FeedResult> {
  const today = new Date().toISOString().slice(0, 10);
  const parts = await each(chapters, 3, async (c) => parseAu(await getText(net, `${AU}/section-${AU_SECTIONS.find(([, last]) => c <= last)![0]}/chapter-${c}`), today));
  return { version: today, leaves: parts.flat() };
}

// ---------- Turkey ----------
const TR = "https://ticaret.gov.tr/ithalat/ithalat-mevzuati/ithalat-rejimi-karari-igv-karari-ve-ithalat-tebligleri";
export const TR_PAGE = TR;
const TR_FTA = [...EU, ...EFTA, "AL", "VE", "GB", "BA", "MA", "FO", "PS", "GE", "KR", "IL", "ME", "XK", "MK", "MY", "EG", "MU", "MD", "RS", "SG", "CL", "TN"];
const TR_GSP = "BO CV CK PH KE KG CG FM NG NU UZ PK LK TJ".split(" ");
/** Columns of the industrial list; 5 (special incentives) is left out, 7 is every other country. */
const TR_NUMBERED: Record<string, string[]> = { "1": TR_FTA, "2": ["QA"], "3": ["AE"], "4": LDC, "6": TR_GSP, "7": ["*"] };
/** Column titles of the farm and food lists. */
const TR_NAMED: [RegExp, string[]][] = [[/^AB$/, EU], [/^BK$/, ["GB"]], [/^EFTA$/, EFTA], [/^F ?ADA/, ["FO"]], [/^GUR$/, ["GE"]], [/^B ?HER$/, ["BA"]], [/^G ?KORE$/, ["KR"]], [/^MLZY?$/, ["MY"]], [/^SI?NG$/, ["SG"]], [/^KOS$/, ["XK"]], [/^VNZ$/, ["VE"]], [/^BAE$/, ["AE"]], [/^IRAN$/, ["IR"]], [/^E ?A ?G ?U$/, LDC], [/^G ?Y ?U$/, TR_GSP], [/^D ?U$/, ["*"]]];
const latin = (s: string) => s.toUpperCase().replace(/İ/g, "I").replace(/Ü/g, "U").replace(/Ö/g, "O").replace(/Ş/g, "S").replace(/Ğ/g, "G").replace(/Ç/g, "C").replace(/[.\-\s]+/g, " ").trim();
const colNo = (c: string) => [...c].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0);

/** One sheet: 12-digit code, then a rate per group of countries. */
export function parseTrSheet(rows: Record<string, string>[], partial = false): { code: string; cells: { o: string[]; r: Rate | null }[] }[] {
  const out: { code: string; cells: { o: string[]; r: Rate | null }[] }[] = [];
  const cols = new Map<string, string[]>();
  let codeCol = "";
  for (const row of rows) {
    const cells = Object.entries(row).filter(([, v]) => v.trim()).sort((a, b) => colNo(a[0]) - colNo(b[0]));
    const first = cells[0];
    if (!first) continue;
    const raw = digits(first[1]);
    if (/^[\d.\s]+$/.test(first[1]) && raw.length >= 11 && raw.length <= 12 && cols.size) {
      codeCol ||= first[0];
      out.push({ code: raw.padStart(12, "0"), cells: [...cols].map(([c, o]) => ({ o, r: trRate(row[c], partial) })) });
      continue;
    }
    if (out.length) continue; // a title inside the list
    for (const [c, v] of cells) {
      const t = latin(v);
      // The second block (farm component, extra charge) repeats the titles: only the first is the duty.
      const closed = [...cols].find(([, o]) => o[0] === "*");
      if (closed && colNo(c) > colNo(closed[0])) continue;
      const o = TR_NUMBERED[t] ?? (/^\d$/.test(t) ? null : t.split(",").flatMap((x) => TR_NAMED.find(([re]) => re.test(x.trim()))?.[1] ?? []));
      if (!o?.length) continue;
      // "3" stands twice in one header, the later column is the right one for the numbers after it.
      for (const [k, v2] of cols) if (v2 === o && /^\d$/.test(t)) cols.delete(k);
      cols.set(c, o);
    }
  }
  return out;
}
/** "0(1) (2)": marks of footnotes; "4,5 MIN 0,3 EUR Adet MAX 0,8 EUR Adet": the percent is kept, the limits are not counted. */
function trRate(v: string | undefined, partial: boolean): Rate | null {
  const t = (v ?? "").replace(/\(\d\)/g, "").replace(/\s+/g, " ").trim();
  const limited = /^(\d+(?:,\d+)?) ?(?:MIN|MAX)/i.exec(t);
  const r = pct(t) ?? (limited ? { ...pct(limited[1])!, unread: true } : parseRate(t.replace(/\/ ?net/gi, "").replace(/EURO?/gi, "EUR")));
  return r && partial ? { ...r, unread: true } : r;
}
export function parseTr(books: Map<string, Buffer>[], extra: Map<string, Buffer>[]): Leaf[] {
  const leaves = new Map<string, Leaf>();
  const text = (rows: Record<string, string>[]) => latin(rows.slice(0, 6).flatMap((r) => Object.values(r)).join(" "));
  for (const files of books) for (const name of sheetNames(files)) {
    const rows = sheetRows(files, name);
    // Lists V–VII are suspensions for a use, annex 1 is a list of countries: no rates for every importer there.
    if (/^(V|VI|VII) SAYILI|NIHAI KULLANIM/.test(text(rows))) continue;
    // List III: the farm component comes on top of the percent.
    for (const x of parseTrSheet(rows, /^III SAYILI/.test(text(rows)))) {
      const mfn = x.cells.find((c) => c.o[0] === "*")?.r;
      if (mfn) leaves.set(x.code, { code: x.code, m: [{ k: "mfn", o: ["*"], r: mfn }, ...prefs(x.cells.filter((c) => c.o[0] !== "*"), mfn)] });
    }
  }
  for (const files of extra) for (const name of sheetNames(files)) {
    if (/^Calisma|^Çalışma/i.test(name)) continue; // a working copy
    for (const x of parseTrSheet(sheetRows(files, name))) {
      const leaf = leaves.get(x.code);
      if (!leaf) continue;
      const own = x.cells.filter((c) => c.o[0] !== "*");
      const by = new Map<string, Measure>();
      for (const { o, r } of own) if (r && (r.pct || r.sp)) by.set(JSON.stringify(r), { k: "additional", o: [...(by.get(JSON.stringify(r))?.o ?? []), ...o], r });
      const rest = x.cells.find((c) => c.o[0] === "*")?.r;
      leaf.m = [...leaf.m.filter((m) => m.k !== "additional"), ...by.values(), ...(rest && (rest.pct || rest.sp) ? [{ k: "additional" as const, o: ["*"], x: own.flatMap((c) => c.o), r: rest }] : [])];
    }
  }
  return [...leaves.values()];
}
const books = (zip: Map<string, Buffer>) => [...zip.values()].filter((b) => b.length > 100 && b.readUInt32LE(0) === 0x04034b50).map((b) => unzip(b)).filter((f) => f.has("xl/workbook.xml"));
export async function loadTr(net: Net, previous?: string | null): Promise<FeedResult> {
  const index = await getText(net, TR);
  const find = async (re: RegExp, known: string) => {
    const page = new URL(re.exec(index)?.[1] ?? known, TR).href;
    const url = /href="([^"]*\/data\/[^"]+\.zip)"/i.exec(await getText(net, page))?.[1];
    if (!url) throw new Error("no file on the page");
    return new URL(url, TR).href;
  };
  const main = await find(/href="([^"]*\/1-ithalat-rejimi-karari[^"]*)"/, `${TR}/1-ithalat-rejimi-kararikarar-sayisi3350karar-metni-ve-tablolar-konsolide-edilmis-olup-gunceldir`);
  const extra = await find(/href="([^"]*\/2-ithalatta-ilave-gumruk-vergisi[^"]*)"/, "");
  const [a, b] = [await getBytes(net, main), await getBytes(net, extra)];
  // The second file keeps its name when it changes.
  const version = `${decodeURIComponent(main.split("/").pop()!)}, ${createHash("sha256").update(a).update(b).digest("hex").slice(0, 12)}`;
  if (version === previous) return { version, leaves: null };
  return { version, leaves: parseTr(books(unzip(Buffer.from(a))), books(unzip(Buffer.from(b)))) };
}
