/**
 * What the Commission publishes next to the Common Customs Tariff: Kazakhstan's own lower rates (its WTO obligations), rates of
 * the trade agreements with Vietnam, Iran, Serbia, Mongolia and the UAE, and the public register of anti-dumping, countervailing
 * and safeguard measures.
 */
import type { Leaf, Measure } from "../tariff-live";
import { EU } from "../eu";
import type { Rate } from "../tariff-rate";
import { MONTHS, eaeuRate, iso, pdfItems, rows, type Item } from "./eaeu";
import { AGENT, cellText, digits, getBytes, getText, type Net } from "./net";

const BASE = "https://eec.eaeunion.org/comission/department/catr/ttr/";
const KZ_PAGE = `${BASE}stavki.php`;

/** rest0: goods that are not in the list are free of duty; otherwise nothing is said about them. to: right edge of the codes. */
type Agreement = { country: string; page: string; to: number; rest0?: boolean; known: string };
export const AGREEMENTS: Agreement[] = [
  { country: "VN", page: `${BASE}vietnam-pref.php`, to: 185, rest0: true, known: "Preferences/Vietnam/перечень Вьетнам на 22-01-2026.pdf" },
  { country: "IR", page: `${BASE}iran-pref.php`, to: 205, rest0: true, known: "Preferences/Iran/перечень ИРАН на 01-07-2026.pdf" },
  { country: "RS", page: `${BASE}serbia-pref.php`, to: 195, rest0: true, known: "Preferences/Serbia/Перечень Сербия на 22-01-2026.pdf" },
  { country: "MN", page: `${BASE}Preferences/Mongolia/mongolia-pref.php`, to: 180, known: "Preferences/Mongolia/Перечень_Монголия на 22-07-2026.pdf" },
  { country: "AE", page: `${BASE}Preferences/UAE/index.php`, to: 135, known: "Preferences/UAE/Перечень.pdf" },
];
const KZ_KNOWN = "Kazakhstan/ПЕРЕЧЕНЬ РК на 01-11-2026.pdf";

/** The newest list on the page; the one known in December 2026 when the page is closed for our network. */
export async function listUrl(net: Net, page: string, known: string) {
  const html = await getText(net, page).catch(() => "");
  const dated = (u: string) => { const m = /(\d\d)-(\d\d)-(\d{4})\.pdf$/.exec(u); return m ? iso(m[1], m[2], m[3]) : ""; };
  const found = [...html.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) => new URL(m[1].replace(/&amp;/g, "&"), page).href)
    .filter((u) => /\/перечень[^/]*$/i.test(decodeURIComponent(u))).sort((a, b) => dated(b).localeCompare(dated(a)));
  return found[0] ?? new URL(encodeURI(known), BASE).href;
}

export type Entry = { code: string; text: string; refs: string[] };
const HEADER = /^(Ставка( ввозной)?|ввозной|таможенной|пошлины|\(в процентах( от)?|от таможенной|стоимости либо|в евро, либо( в)?|(в )?долларах США\)\*?|\(в процентах .*|на \d{4}|год( и)?|последую-|щие|годы)$/;

/** Codes and rates of a list. year: the list has a column for every year. Small raised figures are marks of footnotes. */
export function parseList(items: Item[], to: number, year?: number): Entry[] {
  const out: Entry[] = [];
  const small = (i: Item) => i.h < 11;
  let from = 0, till = Infinity;
  if (year) {
    // "на 2026", "на 2027"… above the columns, the last one is for all later years.
    const heads = items.filter((i) => i.page === items[0]?.page && /^на \d{4}$/.test(i.s.trim())).map((i) => ({ x: i.x, y: Number(i.s.trim().slice(3)) })).sort((a, b) => a.x - b.x);
    const k = heads.findLastIndex((h) => h.y <= year);
    if (k < 0) return out;
    from = k ? (heads[k - 1].x + heads[k].x) / 2 + 20 : heads[k].x - 15;
    till = heads[k + 1] ? (heads[k].x + heads[k + 1].x) / 2 + 20 : Infinity;
  } else {
    const head = items.filter((i) => i.x > 330 && HEADER.test(i.s.trim())).map((i) => i.x);
    if (!head.length) return out;
    from = Math.min(...head) - 6;
  }
  let cur: Entry | null = null, page = 0, head = false;
  for (const row of rows(items)) {
    const line = row.items.map((i) => i.s).join("").trim();
    if (row.page !== page) { page = row.page; head = true; if (/^\d{1,3}$/.test(line)) continue; } // number of the page
    if (/^_{5,}/.test(line)) { if (out.length) break; continue; } // footnotes follow
    const left = row.items.filter((i) => i.x < to && !small(i)).map((i) => i.s).join("").trim();
    if (/^(из )?\d{4}( \d|$)/.test(left)) {
      head = false;
      cur = { code: digits(left), text: "", refs: [] };
      out.push(cur);
    }
    if (!cur) continue;
    for (const i of row.items) {
      const s = i.s.trim();
      // A long rate begins a little to the left of its column.
      if (i.x < (/^\d+(,\d+)?.*евро|^\d+,\d+$/.test(s) ? from - 25 : from) || i.x >= till || (head && HEADER.test(s))) continue;
      if (small(i)) cur.refs.push(...s.split(/\D+/).filter(Boolean));
      else cur.text += ` ${s}`;
    }
  }
  return out.map((e) => ({ ...e, text: e.text.replace(/\*/g, "").replace(/\s+/g, " ").trim() }));
}

type Span = { from?: string; to?: string };
/** Footnotes of the Kazakh list: from when its rate, or the common one instead of it, is in use. */
export function parseKzNotes(items: Item[]): Map<string, { common: boolean; spans: Span[] }> {
  const out = new Map<string, { common: boolean; spans: Span[] }>();
  const texts: { n: string; s: string }[] = [];
  let on = false, n = "";
  for (const row of rows(items)) {
    const s = row.items.map((i) => i.s).join(" ").replace(/\s+/g, " ").trim();
    if (/^_{5,}/.test(s)) { on = true; continue; }
    if (!on) continue;
    const m = /^(\d{1,2})(?: (?=[СП])|$)/.exec(s);
    if (m && row.items[0].h < 11) { n = m[1]; texts.push({ n, s: s.slice(m[0].length) }); }
    else if (texts.length && !/^\d+$/.test(s)) texts[texts.length - 1].s += ` ${s}`;
  }
  const date = (d: string, m: string, y: string) => iso(d.padStart(2, "0"), String(MONTHS.indexOf(m) + 1).padStart(2, "0"), y);
  for (const t of texts) {
    const use = /применяется (.*)$/.exec(t.s)?.[1];
    if (!use) continue;
    const spans = [...use.matchAll(/с (\d{1,2}) ([а-я]+) (\d{4}) г\.(?: по (\d{1,2}) ([а-я]+) (\d{4}) г\.)?/g)].map((m) => ({ from: date(m[1], m[2], m[3]), ...(m[4] ? { to: date(m[4], m[5], m[6]) } : {}) }));
    if (spans.length) out.set(t.n, { common: /Единого таможенного тарифа/.test(t.s), spans });
  }
  return out;
}

/** Kazakhstan's rates in force today by code. */
export function kzRates(items: Item[], today: string) {
  const notes = parseKzNotes(items);
  const rates = new Map<string, Rate>(), bad: string[] = [];
  for (const e of parseList(items, 185)) {
    const now = (r: string) => notes.get(r)?.spans.some((s) => (!s.from || s.from <= today) && (!s.to || s.to >= today));
    if (e.refs.some((r) => notes.has(r) && (notes.get(r)!.common ? now(r) : !now(r)))) continue;
    const r = eaeuRate(e.text);
    if (r) rates.set(e.code, r);
    else bad.push(`KZ ${e.code}: ${e.text}`);
  }
  return { rates, bad };
}

/** Preferential rates by code; "common": the agreement leaves the general rate, "less": a share off it. */
export type PrefRate = Rate | "common" | { less: number };
export function prefRates(entries: Entry[], country: string) {
  const rates = new Map<string, PrefRate>(), bad: string[] = [];
  for (const e of entries) {
    const less = /^скидка (\d+) %/.exec(e.text);
    const r = /^ставка ЕТТ/.test(e.text) ? "common" : less ? { less: Number(less[1]) } : eaeuRate(e.text);
    if (r) rates.set(e.code, r);
    else bad.push(`${country} ${e.code}: ${e.text}`);
  }
  return { rates, bad };
}

/** The entry for a tariff line: its own code, else the nearest heading above it. */
export function nearest<T>(rates: Map<string, T>, code: string): T | undefined {
  for (let n = 10; n >= 4; n--) { const r = rates.get(code.slice(0, n)); if (r !== undefined) return r; }
  return undefined;
}

// ── The register of trade defence measures ─────────────────────────────────────────────────────────────────────────────

const REGISTER = "https://remedies.eaeunion.org/spd2/find?collection=zvr.v_actionsregistry&limit=1000";
type Action = { investigationnumber?: string; investigationtype?: string; actual?: boolean; startdate?: string; enddate?: string; modified?: string; exportingcountrycode?: string[]; tnved?: string[]; actiondescription?: string };
export type Defence = { id: string; codes: string[]; m: Measure };

/** Words of the decisions for the countries, to tell the rates of one measure apart. */
const STEMS: Record<string, string> = {
  CN: "Китай", UA: "Украин", TR: "Турец|Турци", JP: "Япони", TH: "Таиланд", MY: "Малайзи", AZ: "Азербайджан", IN: "Инди(?!визуал)", GE: "Грузи", UZ: "Узбекистан", KR: "Коре", TW: "Тайван", VN: "Вьетнам", ID: "Индонези", IR: "Иран",
  BR: "Бразили", ZA: "Южно-Африкан", HK: "Гонконг", MO: "Макао", DE: "Герман", IT: "Итал", PL: "Польш", US: "Соединенн\\S+ Штат", EU: "Европейск\\S+ союз", GB: "Великобритан|Соединенн\\S+ Королевств",
};
const KINDS: Record<string, "antidumping" | "countervailing" | "additional"> = { AD: "antidumping", CV: "countervailing", AS: "countervailing", SG: "additional" };

/**
 * Codes that also cover goods outside the measure for sure (a wheel without a truck tyre, any aluminium article besides cookware):
 * the duty is a warning there, not a part of the sum.
 */
const WIDE = ["8708709909", "7616991008", "7616999008"];

/** Measures in force on the day: for each country the rate of the producers that have no own one, or the highest. */
export function parseActions(list: Action[], today: string): { defence: Defence[]; bad: string[] } {
  const defence: Defence[] = [], bad: string[] = [];
  for (const a of list) {
    const kind = KINDS[a.investigationtype ?? ""];
    const day = (d?: string) => (d ?? "").slice(0, 10);
    if (a.actual === false || (a.startdate && day(a.startdate) > today) || (a.enddate && day(a.enddate) < today)) continue;
    const id = a.investigationnumber ?? "?";
    const text = cellText((a.actiondescription ?? "").replace(/<\/(p|li|div)>/gi, "; ")).replace(/\s+/g, " ").split(/[А-Я]\. ?(?:Совместные )?[Цц]еновые обязательства/)[0];
    const codes = (a.tnved ?? []).map(digits).filter((c) => c.length >= 4);
    const countries = a.exportingcountrycode ?? [];
    // Different goods with rates of their own in one measure: which one applies depends on the goods.
    const goods = /(^|[\s;:])б\) /.test(text);
    const found = new Map<string, { rate: number; other: boolean }[]>();
    let now: string[] = [];
    for (const part of text.split(/;|(?=[А-Я]\. )/)) {
      const named = countries.filter((c) => STEMS[c] && new RegExp(STEMS[c]).test(part));
      if (named.length) now = named;
      for (const m of part.matchAll(/(\d+(?:[.,]\d+)?) ?%/g)) for (const c of countries.length === 1 ? countries : now) found.set(c, [...(found.get(c) ?? []), { rate: Number(m[1].replace(",", ".")), other: /прочих/.test(part) }]);
    }
    const all = [...text.matchAll(/(\d+(?:[.,]\d+)?) ?%/g)].map((m) => Number(m[1].replace(",", ".")));
    if (!kind || !codes.length || !countries.length || !all.length) { bad.push(`${id}: ${text.slice(0, 120)}`); continue; }
    for (const c of countries) {
      const own = found.get(c) ?? (new Set(all).size === 1 ? [{ rate: all[0], other: true }] : null);
      if (!own) { bad.push(`${id} ${c}: ${text.slice(0, 120)}`); continue; }
      const other = own.filter((x) => x.other);
      const pct = Math.max(...(other.length ? other : own).map((x) => x.rate));
      const o = c === "ALL" ? ["*"] : c === "EU" ? EU : [c];
      const wide = (code: string) => goods || code.length < 10 || WIDE.includes(code);
      for (const part of [false, true]) {
        const mine = codes.filter((x) => wide(x) === part);
        if (mine.length) defence.push({ id, codes: mine, m: { k: kind, o, r: { pct }, ...(part ? { part } : {}) } });
      }
    }
  }
  return { defence, bad };
}

async function readActions(net: Net): Promise<Action[]> {
  // The query of the register's own public page: everybody may read it, without signing in.
  const res = await net.fetch(REGISTER, { method: "POST", body: "{}", cache: "no-store", headers: { "user-agent": AGENT, "content-type": "text/plain" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${REGISTER}`);
  const list = ((await res.json()) as { result?: Action[] }).result ?? [];
  if (list.length < 20 || !list.some((a) => a.actual)) throw new Error(`register of measures: only ${list.length} records`);
  return list;
}

// ── Everything together ────────────────────────────────────────────────────────────────────────────────────────────────

/** Mark of a line whose trade defence measures are known, also when there are none. */
export const DEFENCE_READ = "defence";

export type Extra = { kz?: Map<string, Rate>; prefs: { country: string; rest0?: boolean; rates: Map<string, PrefRate> }[]; defence?: Defence[] };

export function addExtra(leaves: Leaf[], x: Extra): Leaf[] {
  // An outdated code of the register means the lines that begin with it without the closing zeros.
  const codes = new Set(leaves.map((l) => l.code));
  const sorted = [...codes];
  const defence = x.defence?.map((d) => ({ ...d, codes: d.codes.map((c) => (c.length < 10 || codes.has(c) ? c : [9, 8, 6].map((n) => c.slice(0, n)).find((p) => /^0*$/.test(c.slice(p.length)) && sorted.some((s) => s.startsWith(p))) ?? c)) }));
  return leaves.map((l) => {
    const general = l.m.find((m) => m.k === "mfn" && !m.i)?.r;
    const m = [...l.m];
    const kz = x.kz && nearest(x.kz, l.code);
    if (kz) m.push({ k: "mfn", o: ["*"], i: ["KZ"], r: kz });
    if (general) {
      const by = new Map<string, Measure>();
      for (const p of x.prefs) {
        const own = nearest(p.rates, l.code) ?? (p.rest0 ? { pct: 0 } : null);
        if (!own) continue;
        // The general rate is written down too: then it is known that the agreement gives nothing.
        const r: Rate = own === "common" ? general : "less" in own ? { ...general, pct: (general.pct * (100 - own.less)) / 100, ...(general.sp ? { sp: { ...general.sp, amount: (general.sp.amount * (100 - own.less)) / 100 } } : {}) } : own;
        const key = JSON.stringify(r), have = by.get(key);
        if (have) have.o.push(p.country);
        else by.set(key, { k: "pref", o: [p.country], r });
      }
      m.push(...by.values());
    }
    for (const d of defence ?? []) if (d.codes.some((c) => l.code.startsWith(c))) m.push(d.m);
    return { ...l, m, ...(defence ? { notes: [...(l.notes ?? []), DEFENCE_READ] } : {}) };
  });
}

/** Addresses of the lists and the state of the register: what the edition of the whole tariff depends on. */
export async function findExtra(net: Net, today: string) {
  const kz = await listUrl(net, KZ_PAGE, KZ_KNOWN);
  const prefs = [];
  for (const a of AGREEMENTS) prefs.push({ ...a, url: await listUrl(net, a.page, a.known) });
  const actions = await readActions(net).catch((e) => String((e as Error).message ?? e));
  const file = (u: string) => decodeURIComponent(u).match(/(\d\d-\d\d-\d{4})\.pdf$/)?.[1] ?? "-";
  const inForce = typeof actions === "string" ? "?" : `${parseActions(actions, today).defence.length}@${actions.map((a) => (a.modified ?? "").slice(0, 10)).sort().pop()}`;
  return { kz, prefs, actions, version: `KZ ${file(kz)}, FTA ${prefs.map((p) => file(p.url)).sort().pop()}, AD ${inForce}` };
}

/** Reads the lists. missed: parts that could not be read. */
export async function loadExtra(net: Net, found: Awaited<ReturnType<typeof findExtra>>, today: string) {
  const extra: Extra = { prefs: [] }, bad: string[] = [], missed: string[] = [];
  const part = async (name: string, min: number, read: () => Promise<number>) => {
    try {
      const n = await read();
      if (n < min) throw new Error(`only ${n} lines`);
    } catch (e) { missed.push(`${name}: ${String((e as Error).message ?? e).slice(0, 90)}`); }
  };
  await part("KZ", 2500, async () => {
    const r = kzRates(await pdfItems(await getBytes(net, found.kz)), today);
    bad.push(...r.bad);
    if (r.rates.size >= 2500) extra.kz = r.rates;
    return r.rates.size;
  });
  for (const a of found.prefs) await part(a.country, 200, async () => {
    const entries = parseList(await pdfItems(await getBytes(net, a.url)), a.to, a.country === "AE" ? Number(today.slice(0, 4)) : undefined);
    const r = prefRates(entries, a.country);
    bad.push(...r.bad);
    // An unread line must not become "free of duty".
    for (const b of r.bad) r.rates.set(b.split(/[ :]/)[1], "common");
    if (r.rates.size >= 200) extra.prefs.push({ country: a.country, rest0: a.rest0, rates: r.rates });
    return r.rates.size;
  });
  await part("AD", 5, async () => {
    if (typeof found.actions === "string") throw new Error(found.actions);
    const r = parseActions(found.actions, today);
    bad.push(...r.bad);
    extra.defence = r.defence;
    return r.defence.length;
  });
  return { extra, bad, missed };
}
