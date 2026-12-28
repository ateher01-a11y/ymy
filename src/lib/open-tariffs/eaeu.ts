/**
 * The Common Customs Tariff of the EAEU from the Commission's own publication: one PDF per chapter with 10-digit codes and
 * rates, and a PDF of notes (temporary and Russia-only rates). Lists published next to it are in eaeu-lists.ts. https://eec.eaeunion.org/comission/department/catr/ett/
 */
import type { Leaf, Measure } from "../tariff-live";
import { parseRate, type Rate } from "../tariff-rate";
import { addExtra, findExtra, loadExtra } from "./eaeu-lists";
import { getBytes, getText, type FeedResult, type Net } from "./net";

export const EAEU_PAGE = "https://eec.eaeunion.org/comission/department/catr/ett/";
const OLD = "https://eec.eaeunion.org/upload/files/catr/ett/";
const NEW = "https://eec.eaeunion.org/comission/department/catr/ett/ru.2022/";

/**
 * Chapters and dates as listed on the page in December 2026. The page refuses some hosting networks while the files open:
 * then this list is used, and newer editions are looked up by hand. "44@01.11.2026": chapter and date in the file name.
 */
const KNOWN_OLD = "01@25.04.2022 02 03@28.03.2022 04@25.04.2022 05@28.04.2022 06@25.04.2022 07@08.05.2022 09@25.04.2022 10@25.04.2022 13@25.04.2022 19@25.04.2022 22@25.04.2022 24 36 41 42 43@25.04.2022 46 50 57 64 66 67 68@25.04.2022 69@08.05.2022 75@25.04.2022 76@08.05.2022 78@25.04.2022 79 80 88 89 91 92 93 95 97";
const KNOWN_NEW = "08@28.07.2024 " + "11 12 14 15 17 18 21 25 30 33 34 35 37 38 39 40 45 47 48 49 52 53 54 55 56 58 59 60 72 73 74 82 83 94 96".split(" ").map((c) => `${c}@08.03.2026`).join(" ")
  + " 16@10.09.2023 20@12.06.2025 23@19.02.2023 26@24.08.2026 27@11.07.2026 28@17.08.2026 29@11.07.2026 31@03.12.2023 32@01.07.2026 44@01.11.2026 51@07.02.2026 61@01.11.2026 62@01.11.2026 63@12.06.2025 65@01.11.2026 70@17.03.2024 71@25.01.2026 81@08.10.2026 84@01.11.2026 85@01.11.2026 86@20.03.2023 87@22.01.2026 90@01.11.2026";
const file = (base: string) => (x: string) => { const [c, d] = x.split("@"); return `${base}ru.${c}_2022${d ? `_${d}` : ""}.pdf`; };
const KNOWN = [...KNOWN_OLD.split(" ").map(file(OLD)), ...KNOWN_NEW.split(" ").map(file(NEW)), `${NEW}${encodeURIComponent("Примечания к ЕТТ_01.11.2026.pdf")}`];

export type Item = { page: number; x: number; y: number; h: number; s: string };
export async function pdfItems(data: Uint8Array): Promise<Item[]> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data);
  const out: Item[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const { items } = await page.getTextContent();
    for (const i of items) if ("str" in i && i.str.trim()) out.push({ page: p, x: i.transform[4], y: i.transform[5], h: i.height, s: i.str });
    page.cleanup();
  }
  await pdf.loadingTask.destroy();
  return out;
}

export type Note = { rate: Rate; from?: string; to?: string; ru?: boolean };
export const iso = (d: string, m: string, y: string) => `${y}-${m}-${d}`;
export const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

/** "5 %", "15 % …, но не менее 0,09 евро за 1 кг", "10 плюс 0,2 евро за 1 кг": the tariff leaves the percent sign out. */
export function eaeuRate(text: string): Rate | null {
  const t = text.replace(/\s+/g, " ").replace(/Ставка ввозной таможенной пошлины .*?США\)/g, "").replace(/ ,/g, ",").replace(/доллар\S* США/g, "USD").replace(/ пару/g, " шт").replace(/\(ноль\)/g, "").replace(/ от таможенной стоимости/g, "").trim();
  // "13 или 0,5 евро за 1 л в зависимости, что ниже": never more than the percent. "0,5 евро за 1 см³, но не менее 15": at least it.
  const part = (x: string) => /^(\d+(?:,\d+)?)(?: %)?$/.exec(x.replace(/ ?в зависимости.*$| ?что ниже.*$/, "").trim())?.[1];
  const least = /что ниже/.test(t) ? t.split(" или ").map(part).find(Boolean) : /^[\d,]+ (?:евро|USD) за .*?не менее (\d+(?:,\d+)?)(?: %)?(?=$| и|,| ?но)/.exec(t)?.[1];
  if (least) return { pct: Number(least.replace(",", ".")), unread: true };
  const m = /^(\d+(?:,\d+)?)(?: %)?(?=$|,(?!\d)| плюс| но)/.exec(t);
  return parseRate(m ? `${m[1]} %${t.slice(m[0].length).replace(/^,/, "")}`.replace("плюс", "+") : t);
}

/** One note to the tariff: a rate for a period or for Russia only. Null: repealed. */
export function parseNote(text: string): Note[] {
  let t = text.replace(/\s+/g, " ").replace(/(\d{1,2}) ([а-я]+) (\d{4}) г\.(?= ?(?:включительно|по|$))/g, (all, d, mon, y) => (MONTHS.includes(mon) ? `${d.padStart(2, "0")}.${String(MONTHS.indexOf(mon) + 1).padStart(2, "0")}.${y}` : all));
  const ru = /в Российскую Федерацию/.test(t);
  t = t.replace(/^.*?в размере/, "");
  if (t === text) return [];
  // "0 % … применяется с A по B включительно, с C – в размере 5 %": several periods of one note.
  return t.split(/, (?:с \d[\d.]+ (?:–|-) )?в размере /).flatMap((part) => {
    const rate = eaeuRate(part.split(/,? применяется/)[0].replace(/,$/, ""));
    if (!rate) return [];
    const from = /(?:применяется|^| )с (\d\d)\.(\d\d)\.(\d{4})/.exec(part), to = /по (\d\d)\.(\d\d)\.(\d{4})/.exec(part);
    return [{ rate, ...(from ? { from: iso(from[1], from[2], from[3]) } : {}), ...(to ? { to: iso(to[1], to[2], to[3]) } : {}), ...(ru ? { ru } : {}) }];
  });
}

const REF = /^\d{1,3}\s*[СC]\)$/;
/** Notes by number: the number stands in the left margin, a little off the first line of its text. */
export function parseNotes(items: Item[]): Map<string, Note[]> {
  const out = new Map<string, Note[]>();
  // Every note begins with a sentence of its own ("Ставка…", "Примечание утратило…"): cut the text there, in reading order.
  const lines = rows(items);
  const texts: { page: number; y: number; s: string }[] = [];
  const nums: { page: number; y: number; n: string }[] = [];
  for (const l of lines) {
    const num = l.items.map((i) => i.s).join("").match(/^\s*(\d{1,3})\s*[СC]\)/);
    if (num) nums.push({ page: l.page, y: l.y, n: num[1] });
    const s = l.items.map((i) => i.s).join(" ").replace(/^\s*\d{1,3}\s*[СC]\s*\)\s*/, "").trim();
    if (/^(Ставка ввозной|Примечание утратило)/.test(s)) texts.push({ page: l.page, y: l.y, s });
    else if (s && texts.length) texts[texts.length - 1].s += ` ${s}`;
  }
  for (const t of texts) {
    // The number is on the same page within two lines of the first line.
    const n = nums.filter((q) => q.page === t.page).sort((a, b) => Math.abs(a.y - t.y) - Math.abs(b.y - t.y))[0];
    if (n && Math.abs(n.y - t.y) < 14 && !out.has(n.n)) out.set(n.n, parseNote(t.s));
  }
  return out;
}

/** Text items gathered into lines: the same page and height, raised note marks included. */
export function rows(items: Item[]) {
  const out: { page: number; y: number; items: Item[] }[] = [];
  for (const i of [...items].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)) {
    const last = out[out.length - 1];
    if (last && last.page === i.page && last.y - i.y < 6) last.items.push(i);
    else out.push({ page: i.page, y: i.y, items: [i] });
  }
  for (const r of out) r.items.sort((a, b) => a.x - b.x);
  return out;
}

export function parseChapter(items: Item[], notes: Map<string, Note[]>, today: string): { leaves: Leaf[]; bad: string[] } {
  const leaves: Leaf[] = [], bad: string[] = [];
  let code = "", rate = "", refs = "";
  const flush = () => {
    if (/^\d{10}$/.test(code)) {
      const r = eaeuRate(rate);
      if (!r) bad.push(`${code}: ${rate}`);
      else {
        const m: Measure[] = [];
        let main = r;
        for (const n of refs.match(/\d+(?=\s*[СC])/g) ?? []) for (const x of notes.get(n) ?? []) {
          if ((x.from && x.from > today) || (x.to && x.to < today)) continue;
          if (x.ru) m.push({ k: "mfn", o: ["*"], i: ["RU"], r: x.rate });
          else main = x.rate;
        }
        leaves.push({ code, m: [{ k: "mfn", o: ["*"], r: main }, ...m] });
      }
    }
    code = rate = refs = "";
  };
  // A "+" in the margin marks lines with notes to the nomenclature.
  for (const row of rows(items.filter((i) => i.s.trim() !== "+"))) {
    const first = row.items[0];
    const left = row.items.filter((i) => i.x < 180 && i.h > 11).map((i) => i.s).join("").trim();
    if (first.h > 11 && /^\d{4}[\d ]*$/.test(left)) {
      flush();
      code = left.replace(/\D/g, "");
    } else if (/[А-Яа-я]{4}/.test(left) && !/^Код/.test(left)) flush(); // a heading or a note of the chapter
    if (!code) continue;
    const start = rate.length;
    for (const i of row.items) {
      if (i.x < 440) continue;
      if (i.h < 11 || REF.test(i.s.trim())) refs += i.s;
      else rate += (/[\d,]$/.test(rate.slice(start)) && /^[\d,]/.test(i.s.trim()) ? "" : " ") + i.s.trim();
    }
  }
  flush();
  return { leaves, bad };
}

/** File links of the page, the newest edition of a chapter if there are two. */
export function parseIndex(html: string): string[] {
  return [...new Set([...html.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) => new URL(m[1].replace(/&amp;/g, "&"), EAEU_PAGE).href).filter((u) => /\/ett\/.*(ru\.\d\d_|%D0%9F%D1%80%D0%B8%D0%BC%D0%B5%D1%87)/i.test(u)))];
}

export async function loadEaeu(net: Net, previous?: string | null, loaded = false): Promise<FeedResult> {
  const listed = await getText(net, EAEU_PAGE).then(parseIndex).catch(() => []);
  const urls = listed.length >= 90 ? listed : KNOWN;
  const today = new Date().toISOString().slice(0, 10);
  // Temporary rates start and end by date: the tariff is read again every month even when the files are the same.
  const found = await findExtra(net, today);
  const version = `${urls.length} files, ${urls.map((u) => /(\d\d)\.(\d\d)\.(\d{4})\.pdf/.exec(u)).map((m) => (m ? iso(m[1], m[2], m[3]) : "")).sort().pop()} / ${today.slice(0, 7)} / ${found.version}`;
  if (previous === version) return { version, leaves: null };
  const dated = (u: string) => { const m = /(\d\d)\.(\d\d)\.(\d{4})\.pdf/.exec(u); return m ? iso(m[1], m[2], m[3]) : ""; };
  const noteUrl = urls.filter((u) => /Примечания к ЕТТ/.test(decodeURIComponent(u))).sort((a, b) => dated(b).localeCompare(dated(a)))[0];
  const notes = noteUrl ? parseNotes(await pdfItems(await getBytes(net, noteUrl))) : new Map<string, Note[]>();
  const leaves: Leaf[] = [], bad: string[] = [];
  const queue = urls.filter((u) => /\/ru\.\d\d_/.test(u));
  const [more] = await Promise.all([loadExtra(net, found, today), ...[0, 1, 2].map(async () => {
    for (let u = queue.shift(); u; u = queue.shift()) {
      const r = parseChapter(await pdfItems(await getBytes(net, u)), notes, today);
      leaves.push(...r.leaves);
      bad.push(...r.bad);
    }
  })]);
  // Rates that were there must not vanish because a list did not open: the old tariff stays until everything is read.
  if (more.missed.length && loaded) throw new Error(`not read: ${more.missed.join("; ")}`);
  const note = [listed.length >= 90 ? "" : "index page closed, known list used", more.missed.length ? `not read: ${more.missed.join("; ")}` : ""].filter(Boolean).join("; ");
  return { version, leaves: addExtra(leaves, more.extra), bad: [...bad, ...more.bad], note: note || undefined };
}
