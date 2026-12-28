/** United States, Canada and Brazil: whole official tariffs in one file each. */
import { parseHts, type Leaf, type Measure } from "../tariff-live";
import { parseRate } from "../tariff-rate";
import { sheetNames, sheetRows, unzip } from "../xlsx";
import { EU } from "../eu";
import { CPTPP, LDC, cellDate, digits, getBytes, getText, pct, prefs, type FeedResult, type Net } from "./net";

export const US_PAGE = "https://hts.usitc.gov/";
type HtsRow = Parameters<typeof parseHts>[1][number];

export function parseUs(rows: HtsRow[]): Leaf[] {
  const by = new Map<string, HtsRow[]>();
  for (const r of rows) {
    const hs = digits(r.htsno).slice(0, 6);
    if (hs.length === 6 && hs < "980000") by.set(hs, [...(by.get(hs) ?? []), r]);
  }
  return [...by].flatMap(([hs, list]) => parseHts(hs, list));
}
export async function loadUs(net: Net, previous?: string | null): Promise<FeedResult> {
  const release = await getText(net, `${US_PAGE}reststop/currentRelease`).then((t) => String(JSON.parse(t).name ?? "")).catch(() => "");
  if (release && release === previous) return { version: release, leaves: null };
  const rows = JSON.parse(await getText(net, `${US_PAGE}reststop/exportList?from=0101&to=9706&format=JSON&styles=false`)) as HtsRow[];
  return { version: release || new Date().toISOString().slice(0, 10), leaves: parseUs(rows) };
}

const CBSA = "https://www.cbsa-asfc.gc.ca";
export const caPage = (year: number) => `${CBSA}/trade-commerce/tariff-tarif/${year}/menu-eng.html`;
/** Countries of the Canadian tariff's columns. The General Preferential Tariff is left out: its list is by country and good. */
const CA_COLUMNS: Record<string, string[]> = {
  AUT: ["AU"], NZT: ["NZ"], LDCT: LDC, UST: ["US"], MXT: ["MX"], CIAT: ["IL"], CT: ["CL"], CRT: ["CR"], IT: ["IS"], NT: ["NO"], SLT: ["CH", "LI"], PT: ["PE"],
  COLT: ["CO"], JT: ["JO"], PAT: ["PA"], HNT: ["HN"], KRT: ["KR"], CEUT: EU, UAT: ["UA"], CPTPT: CPTPP.filter((c) => c !== "CA" && c !== "GB"), UKT: ["GB"], CPUKT: ["GB"], IDT: ["ID"],
};
/** The General Tariff (35% as a rule) instead of the MFN rate. */
const CA_GENERAL = ["RU", "BY", "KP"];

export function parseCa(rows: Record<string, string>[]): Leaf[] {
  const col = Object.fromEntries(Object.entries(rows[0] ?? {}).map(([k, v]) => [v.trim(), k]));
  if (!col.TARIFF || !col.MFN || !col.GT) throw new Error("unknown columns");
  const out: Leaf[] = [];
  for (const row of rows.slice(1)) {
    const code = digits(row[col.TARIFF]);
    const mfn = parseRate(row[col.MFN], "CAD");
    if (code.length < 6 || !mfn || code >= "98") continue;
    const m: Measure[] = [{ k: "mfn", o: ["*"], x: CA_GENERAL, r: mfn }];
    const general = parseRate(row[col.GT], "CAD");
    m.push({ k: "mfn", o: CA_GENERAL, r: general ?? { pct: 35 } });
    m.push(...prefs(Object.entries(CA_COLUMNS).flatMap(([c, o]) => (col[c] && row[col[c]]?.trim() && row[col[c]].trim() !== "N/A" ? [{ o, r: parseRate(row[col[c]], "CAD") }] : [])), mfn));
    out.push({ code, m });
  }
  return out;
}
export async function loadCa(net: Net, previous?: string | null): Promise<FeedResult> {
  const year = new Date().getUTCFullYear();
  // The new year's tariff appears in the last days of December.
  const page = await getText(net, caPage(year)).catch(() => getText(net, caPage(year - 1)));
  const files = [...page.matchAll(/href="([^"]*01-99-(\d{4})-(\d+)-eng\.xlsx)"/g)].sort((a, b) => Number(b[3]) - Number(a[3]));
  if (!files.length) throw new Error("no file on the page");
  const version = `${files[0][2]}-${files[0][3]}`;
  if (version === previous) return { version, leaves: null };
  return { version, leaves: parseCa(sheetRows(unzip(Buffer.from(await getBytes(net, new URL(files[0][1], CBSA).href))))) };
}

export const BR_PAGE = "https://www.gov.br/mdic/pt-br/assuntos/camex/se-camex/strat/tarifas/vigentes";
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function table(files: Map<string, Buffer>, name: string) {
  const rows = sheetRows(files, name);
  const at = rows.findIndex((r) => Object.values(r).some((v) => plain(v) === "ncm"));
  if (at < 0) return [];
  const head = Object.entries(rows[at]).map(([k, v]) => [k, plain(v)] as const);
  const find = (...w: string[]) => w.map((x) => head.find(([, v]) => v.startsWith(x))?.[0]).find(Boolean);
  const c = { ncm: find("ncm"), ex: find("no ex", "nº ex"), rate: find("aliquota aplicada", "aliquota", "tec"), quota: find("quota"), from: find("inicio"), to: find("termino") };
  const cell = (r: Record<string, string>, k?: string) => (k ? (r[k] ?? "").trim() : "");
  return rows.slice(at + 1).map((r) => ({ code: digits(cell(r, c.ncm)), ex: cell(r, c.ex), rate: pct(cell(r, c.rate)), quota: cell(r, c.quota), from: cellDate(cell(r, c.from)), to: cellDate(cell(r, c.to)) })).filter((r) => r.code.length === 8 && r.rate);
}
export function parseBr(files: Map<string, Buffer>, today: string): Leaf[] {
  const names = sheetNames(files);
  const sheet = (n: string) => names.find((x) => new RegExp(`^Anexo ${n} `).test(x));
  const out = new Map<string, Leaf>();
  for (const n of ["I", "II"]) for (const r of table(files, sheet(n) ?? "-")) out.set(r.code, { code: r.code, m: [{ k: "mfn", o: ["*"], r: r.rate! }] });
  // Exceptions to the common tariff. Those for a part of a code ("Ex 001") are not applied.
  for (const n of ["IV", "V", "VI", "VIII", "IX", "XI"]) {
    const name = sheet(n);
    if (!name) continue;
    for (const r of table(files, name)) {
      if (!/^-?$/.test(r.ex) || (r.from && r.from > today) || (r.to && r.to < today)) continue;
      const leaf = out.get(r.code) ?? { code: r.code, m: [] };
      if (/\d/.test(r.quota)) leaf.m.push({ k: "quota", o: ["*"], r: r.rate! });
      else leaf.m = [{ k: "mfn", o: ["*"], r: r.rate! }, ...leaf.m.filter((m) => m.k !== "mfn")];
      out.set(r.code, leaf);
    }
  }
  return [...out.values()].filter((l) => l.m.some((m) => m.k === "mfn"));
}
export async function loadBr(net: Net, previous?: string | null): Promise<FeedResult> {
  const page = await getText(net, BR_PAGE);
  const url = /href="([^"]*anexos-i-a-x[^"]*\.xlsx)/i.exec(page)?.[1];
  if (!url) throw new Error("no file on the page");
  const today = new Date().toISOString().slice(0, 10);
  const version = `${url.split("/").pop()!.slice(0, 60)} / ${today.slice(0, 7)}`;
  if (version === previous) return { version, leaves: null };
  return { version, leaves: parseBr(unzip(Buffer.from(await getBytes(net, new URL(url, BR_PAGE).href))), today) };
}
