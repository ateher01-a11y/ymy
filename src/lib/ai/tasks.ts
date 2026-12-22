import "server-only";
/** The four jobs of the data assistant: what goes to the model and how its answer is checked. No database here except the budget. */
import type { Leaf } from "@/lib/tariff-live";
import { rateText, type Rate } from "@/lib/tariff-rate";
import { PARTNER_KINDS, readPartnerRow, type PartnerKind } from "@/lib/partner-rates";
import type { knownPlaces } from "@/lib/partner-rates-server";
import type { SourceChange } from "@/lib/open-sources";
import { ask } from "./llm";
import { FEED_GUIDE, source, type Answer } from "./prompts";
import { filePages, withoutContacts, type Page } from "./text";
import { checkRepair, currencyIn, numbersIn, provenMismatches, quoted, toNumber, type Sample } from "./verify";

// ---------- rates of a new tariff edition ----------

export type Evidence = { url: string; status: number; type: string; bytes: Uint8Array | null };
const SAMPLES = 15, PER_FILE = 5, FILES_TRIED = 6, FILE_CHARS = 12_000_000;
const codeAt = (code: string) => new RegExp(`(?<![\\d.])${[...code].join("[\\s.\\-|]*")}(?!\\d)`);
/** The rate to compare: the general one, or a member's own ("KZ" in the tariff of the EAEU). */
const rateIn = (l: Leaf, member?: string) => l.m.find((m) => m.k === "mfn" && (member ? m.i?.includes(member) : !m.i) && m.o.includes("*"))?.r;

/** Title lines of a table above a line: short lines at the top of the sheet and the nearest row of words in several columns. */
function tableHead(lines: string[], at: number): string[] {
  if (lines[at].startsWith("{")) return []; // JSON names its fields in every line
  const top = lines.slice(0, Math.min(6, Math.max(at - 1, 0))).filter((l) => l.length < 1200 && l.includes(" | "));
  const words = (l: string) => { const c = l.split(" | ").map((x) => x.replace(/^[A-Z]{1,2}: /, "").trim()).filter(Boolean); return c.length >= 3 && c.filter((x) => /^[\d(*]|^free$/i.test(x)).length <= c.length * 0.2; };
  for (let i = at - 2; i >= Math.max(0, at - 3000); i--) if (words(lines[i]) && lines[i].length < 1500) return top.includes(lines[i]) ? top : [...top, lines[i]];
  return top;
}

/** A few codes with the lines of the source around them, from different files; codes with a changed rate go first. */
export async function pickSamples(leaves: Leaf[], changes: { code: string; before: Rate; now: Rate }[], files: Evidence[], guideKey = "", member?: string, random = Math.random): Promise<(Sample & { r: Rate })[]> {
  const guide = FEED_GUIDE[guideKey];
  const general = (l: Leaf) => rateIn(l, member);
  const changed = new Map(changes.map((c) => [c.code, c]));
  const shuffled = <T>(a: T[]) => a.map((x) => [random(), x] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  // One code can stand on several lines of the tariff: such codes can't be compared one to one.
  const count = new Map<string, number>();
  for (const l of leaves) count.set(l.code, (count.get(l.code) ?? 0) + 1);
  const pool = leaves.filter((l) => general(l) && count.get(l.code) === 1);
  const out: (Sample & { r: Rate })[] = [];
  const list = shuffled(files.filter((f) => f.status === 200 && f.bytes && f.bytes.length > 2000 && (!guide?.files || guide.files.test(f.url))));
  for (const f of list.slice(0, Math.max(FILES_TRIED, 1))) {
    if (out.length >= SAMPLES) break;
    const pages = await filePages(f.bytes!, decodeURIComponent(f.url.split("/").pop() || "файл"), f.type).then((ps) => ps.filter((p) => !guide?.skip?.test(p.lines.slice(0, 6).join(" ")))).catch(() => [] as Page[]);
    const text = pages.map((p) => p.lines.join("\n")).join("\n");
    if (!pages.length || text.length > FILE_CHARS) continue;
    // A quick look by chapter first: a tariff has thousands of codes and a file holds only some of them.
    const flat = text.replace(/[\s.\-|]/g, "");
    // Searching a file of many megabytes for every code would take a minute: there a part of the codes is enough.
    const some = flat.length < 500_000 ? pool : [...shuffled(pool.filter((l) => changed.has(l.code))).slice(0, 200), ...shuffled(pool).slice(0, 400)];
    const here = shuffled([...new Set(some)].filter((l) => flat.includes(l.code) && !out.some((s) => s.code === l.code))).sort((a, b) => Number(changed.has(b.code)) - Number(changed.has(a.code)));
    let took = 0;
    const want = list.length < 6 ? SAMPLES : PER_FILE;
    for (const l of here.slice(0, 60)) {
      if (took >= want || out.length >= SAMPLES) break;
      const re = codeAt(l.code);
      const found = pages.flatMap((p) => { const at = p.lines.findIndex((x) => re.test(x)); return at < 0 ? [] : [{ p, at }]; }).slice(0, 3);
      if (!found.length) continue;
      const parts = found.map(({ p, at }) => `${p.name}\n${[...tableHead(p.lines, at), "…", ...p.lines.slice(Math.max(at - 1, 0), at + 3)].map((x) => x.slice(0, 900)).join("\n")}`);
      const r = general(l)!;
      out.push({ n: out.length + 1, code: l.code, rate: rateText(r), r, before: changed.has(l.code) ? rateText(changed.get(l.code)!.before) : undefined, excerpt: parts.join("\n\n"), lines: found.map(({ p, at }) => p.lines[at]), footnote: !!guide?.note && found.some(({ p, at }) => guide.note!.test(p.lines[at])) });
      took++;
    }
  }
  return out;
}

export async function checkRates(territory: string, samples: (Sample & { r: Rate })[]) {
  const g = FEED_GUIDE[territory];
  const { data, model } = await ask("DATA", `Источник: ${g?.name ?? territory}.\nГде общая ставка: ${g?.rate ?? "не описано"}\n\n${samples.map((s) => `n=${s.n} код ${s.code}; read: ${s.rate}${s.before ? `; before: ${s.before}` : ""}\n${source(s.excerpt)}`).join("\n\n")}`);
  const proven = provenMismatches(samples, data.items).map((i) => i.n);
  const answered = new Set(data.items.map((i) => i.n));
  const problems: string[] = [];
  const claimed = data.items.filter((i) => i.verdict === "mismatch").length;
  if (claimed > proven.length) problems.push(`${claimed - proven.length} из ${claimed} расхождений ИИ не подтвердились цитатой, они не учтены`);
  if (samples.some((s) => !answered.has(s.n))) problems.push("ИИ ответил не по всем кодам");
  // One odd line can be a footnote; two and a fifth of the sample mean that the reader is wrong.
  return { data, model, proven, problems, bad: proven.length >= 2 && proven.length >= samples.length / 5 };
}

// ---------- a partner's price list ----------

export type PriceRow = Answer<"PRICES">["rows"][number] & { page: string; bad: string[] };
export type PriceDoc = { pages: Page[]; country: string; city: string };
const CHUNK = 20_000, MAX_CHUNKS = 12;

/** Parts of a document for one question each; a page is not split unless it is longer than a part. */
export function chunks(pages: Page[], size = CHUNK): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of pages) for (const [i, line] of [`== ${p.name} ==`, ...p.lines].entries()) {
    const l = line.slice(0, 2000);
    if (cur && (cur.length + l.length > size || (i === 0 && cur.length + p.lines.join("\n").length > size))) { out.push(cur); cur = i ? `== ${p.name}, продолжение ==\n` : ""; }
    cur += `${l}\n`;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

type Known = Awaited<ReturnType<typeof knownPlaces>>;
export const priceFields = (r: Answer<"PRICES">["rows"][number], country: string, city: string): Record<string, string> => ({
  kind: r.kind, country, city: city || r.city, hsPrefix: r.hsPrefix, unit: r.unit, price: r.price, currency: r.currency, minPrice: r.minPrice, validUntil: r.validUntil,
  note: [r.name.slice(0, 200), r.vat === "included" ? "с НДС" : r.vat === "excluded" ? "без НДС" : ""].filter(Boolean).join("; "),
});
const FIELD_RU: Record<string, string> = { kind: "вид услуги", country: "страна", unit: "единица не подходит к услуге", price: "цена не читается", currency: "валюта не названа или нет её курса", minPrice: "минимальная цена", city: "город не найден в списке: выберите его при загрузке", hsPrefix: "код товара", validUntil: "дата" };

/** Everything code can check about one price: the format, the quote, the figure in the quote, the currency and the date. */
export function checkPrice(r: Answer<"PRICES">["rows"][number], text: string, d: { country: string; city: string }, known: Known): string[] {
  const bad: string[] = [];
  const row = readPartnerRow(priceFields(r, d.country, d.city), known);
  if (typeof row === "string") bad.push(FIELD_RU[row] ?? row);
  if (!(PARTNER_KINDS[r.kind as PartnerKind] as readonly string[] | undefined)?.includes(r.unit)) { if (!bad.length) bad.push(FIELD_RU.unit); }
  if (!quoted(r.quote, text)) bad.push("цитаты нет в документе");
  const nums = numbersIn(r.quote);
  if (!(toNumber(r.price) > 0) || !nums.has(toNumber(r.price))) bad.push("этой цены нет в цитате");
  if (r.minPrice && !numbersIn(text).has(toNumber(r.minPrice))) bad.push("минимальной цены нет в документе");
  if (r.currency && !currencyIn(r.currency.toUpperCase(), text)) bad.push("такой валюты нет в документе");
  if (r.validUntil && !text.includes(r.validUntil.slice(0, 4))) bad.push("даты нет в документе");
  return bad;
}

export async function readPrices(d: PriceDoc, known: Known) {
  const pages = d.pages.map((p) => ({ name: p.name, lines: p.lines.map(withoutContacts) }));
  const parts = chunks(pages);
  const head = parts[0]?.slice(0, 1500) ?? "";
  const rows: PriceRow[] = [], skipped: { name: string; reason: string }[] = [], problems: string[] = [];
  let model = "";
  if (parts.length > MAX_CHUNKS) problems.push(`документ очень длинный: прочитано ${MAX_CHUNKS} частей из ${parts.length}`);
  for (const [i, part] of parts.slice(0, MAX_CHUNKS).entries()) {
    const r = await ask("PRICES", `Часть ${i + 1} из ${parts.length}. Страна услуг: ${d.country}.${d.city ? ` Город: ${d.city}.` : ""}\n${i ? `Начало документа (только для валюты, срока и НДС):\n${source(head)}\n` : ""}Прайс:\n${source(part)}`);
    model = r.model;
    for (const x of r.data.rows) {
      if (rows.some((o) => o.quote === x.quote && o.kind === x.kind && o.unit === x.unit && o.price === x.price)) continue;
      const bad = checkPrice(x, `${head}\n${part}`, d, known);
      rows.push({ ...x, page: pages.find((p) => quoted(x.quote, p.lines.join("\n")))?.name ?? "", bad });
    }
    skipped.push(...r.data.skipped);
  }
  // Two prices for the same service: the calculation takes the lowest, so the operator must see it.
  const same = new Map<string, PriceRow[]>();
  for (const r of rows.filter((x) => !x.bad.length)) { const k = [r.kind, r.unit, r.city, r.hsPrefix].join("|"); same.set(k, [...(same.get(k) ?? []), r]); }
  for (const g of same.values()) if (new Set(g.map((x) => `${x.price} ${x.currency}`)).size > 1) problems.push(`несколько цен на одну услугу (${g.map((x) => `${x.price} ${x.currency}`).join(", ")}): расчёт возьмёт самую низкую, оставьте нужную`);
  if (rows.length && !rows.some((r) => !r.bad.length)) problems.push("ни одна цена не прошла проверку кодом");
  return { output: { rows, skipped: skipped.slice(0, 200) }, model, problems };
}

// ---------- a changed page ----------

const cut = (lines: string[], sign: string, max: number) => { const out: string[] = []; let n = 0; for (const l of lines) { if ((n += l.length + 2) > max) { out.push(`${sign} … и ещё ${lines.length - out.length} строк`); break; } out.push(`${sign} ${l.slice(0, 600)}`); } return out; };
export async function explainChange(c: SourceChange) {
  const diff = [...cut(c.removed, "-", 6000), ...cut(c.added, "+", 9000)].join("\n");
  const { data, model } = await ask("CHANGE", `Источник: ${c.name} (${c.country}), темы: ${c.topics.join(", ")}\nАдрес: ${c.url}\n${source(diff)}`);
  const text = [...c.removed, ...c.added].join("\n");
  const quotes = data.quotes.filter((q) => quoted(q, text)), links = data.links.filter((l) => text.includes(l));
  const problems: string[] = [];
  if (data.importance !== "none" && !quotes.length) problems.push("вывод ИИ не подтверждён цитатой: откройте страницу и проверьте сами");
  if (data.effectiveFrom && !text.includes(data.effectiveFrom.slice(0, 4))) problems.push("даты начала нет в изменениях");
  return { output: { ...data, quotes, links }, model, problems };
}

// ---------- a broken reader ----------

export type RepairInput = { territory: string; error: string; page: string; requests: { url: string; status: number }[]; heads: { url: string; text: string }[]; links: { url: string; text: string }[] };
export async function proposeRepair(i: RepairInput) {
  const g = FEED_GUIDE[i.territory];
  const text = `Ошибка: ${i.error}\n\nОткрытые адреса:\n${i.requests.map((r) => `${r.status || "нет ответа"} ${r.url}`).join("\n")}\n\nНачало файлов:\n${i.heads.map((h) => `${h.url}\n${h.text}`).join("\n\n")}\n\nСсылки на сайте источника:\n${i.links.map((l) => `${l.url} ${l.text}`).join("\n")}`;
  const { data, model } = await ask("REPAIR", `Загрузчик: ${g?.name ?? i.territory}. Главная страница: ${i.page}\nЧто он ищет: ${g?.reads ?? "не описано"}\n${source(text)}`);
  const problems = checkRepair(data, { requests: i.requests.map((r) => r.url), links: i.links.map((l) => l.url), page: i.page });
  const quotes = data.quotes.filter((q) => quoted(q, text));
  if (!quotes.length) problems.push("вывод ИИ не подтверждён цитатой");
  return { output: { ...data, quotes }, model, problems };
}
