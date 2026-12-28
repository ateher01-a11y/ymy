/**
 * Checks of the model's answers by code. The rule for every task: a figure or an address counts only if it stands in the
 * source text word for word. What fails is shown to the operator with the reason and cannot be approved.
 */
import { parseRate, rateText, type Rate } from "../tariff-rate";
import { squash } from "./text";

const norm = (s: string) => squash(s).toLowerCase().replace(/[«»“”„"]/g, '"').replace(/[–—−]/g, "-").replace(/ё/g, "е").replace(/\s*\|\s*/g, " ");
/** Is the quote in the text word for word (spaces, case and kinds of quotation marks aside). */
export function quoted(quote: string, text: string) {
  const q = norm(quote);
  return q.length >= 2 && norm(text).includes(q);
}

/** All numbers a text can be read as: "24 000" is 24, 0 and 24000; "1,250" is 1.25 and 1250. */
export function numbersIn(text: string): Set<number> {
  const out = new Set<number>();
  const add = (s: string) => {
    for (const v of [s.replace(/,/g, "."), s.replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", ".")]) if (/^\d+(\.\d+)?$/.test(v)) out.add(Number(v));
  };
  const tokens = squash(text).replace(/['’]/g, "").split(/[^\d.,]+/).map((t) => t.replace(/^[.,]+|[.,]+$/g, "")).filter(Boolean);
  // Thousands parted by spaces: only neighbours with nothing but a space between them.
  for (const run of squash(text).replace(/['’]/g, "").match(/\d{1,3}(?: \d{3})+(?:[.,]\d{1,2})?(?!\d)/g) ?? []) {
    const p = run.split(" ");
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) add(p.slice(i, j + 1).join(""));
  }
  tokens.forEach(add);
  return out;
}
export const toNumber = (s: string) => Number(squash(s).replace(/\s/g, "").replace(",", "."));

const CURRENCY: Record<string, RegExp> = {
  RUB: /руб|₽|\bRUB\b|\bRUR\b/i, USD: /\$|\bUSD\b|долл/i, EUR: /€|\bEUR\b|евро/i, CNY: /¥|\bCNY\b|\bRMB\b|юан|元/i, TRY: /₺|\bTRY\b|\bTL\b/i, KZT: /₸|\bKZT\b|тенге|\bтг\b/i, GBP: /£|\bGBP\b/i, INR: /₹|\bINR\b/i, AED: /\bAED\b|дирхам/i,
};
export const currencyIn = (code: string, text: string) => (CURRENCY[code] ?? new RegExp(`\\b${code.replace(/\W/g, "")}\\b`, "i")).test(text);

/** Does a line contain the figure of a rate. */
function holds(line: string, r: Rate) {
  if (!r.pct && !r.sp) return /free|(?:^|[^\d.,])0(?:[.,]0+)?(?![\d.,])|ноль|беспошл/i.test(line);
  const n = numbersIn(line);
  return [r.pct, r.sp?.amount].some((v) => !!v && n.has(v));
}

export type Sample = { n: number; code: string; rate: string; before?: string; excerpt: string; lines?: string[]; footnote?: boolean };
export type DataItem = { n: number; verdict: string; sourceRate: string; quote: string; why: string };
/** A mismatch counts when the rate named by the model stands in the source and really differs from the one we read. */
export function provenMismatches(samples: (Sample & { r: Rate })[], items: DataItem[]) {
  return items.filter((i) => {
    const s = samples.find((x) => x.n === i.n);
    if (!s || s.footnote || i.verdict !== "mismatch" || !quoted(i.quote, s.excerpt)) return false;
    // The code stands in another table too, and there with the rate we read (an exception to the common tariff): not an error.
    if ((s.lines?.length ?? 0) > 1 && s.lines!.some((l) => !quoted(i.quote, l) && holds(l, s.r))) return false;
    const r = parseRate(/^[\d.,\s]+$/.test(i.sourceRate.trim()) ? `${i.sourceRate} %` : i.sourceRate);
    if (!r || rateText(r) === rateText(s.r)) return false;
    // "25" beside our "25% (min 0.2 EUR/kg)": the second half of the rate stands on the next line.
    if (r.pct === s.r.pct && (!r.sp || !s.r.sp)) return false;
    return holds(i.quote, r);
  });
}

/** New address for a broken reader: only one that is really linked from the source's own site. */
export function checkRepair(o: { cause: string; oldUrl: string; newUrl: string }, known: { requests: string[]; links: string[]; page: string }): string[] {
  if (o.cause !== "moved") return [];
  const out: string[] = [];
  if (!known.requests.includes(o.oldUrl)) out.push("ИИ назвал старый адрес, которого загрузчик не открывал");
  if (!known.links.includes(o.newUrl)) out.push("нового адреса нет среди ссылок на сайте источника");
  try {
    const host = new URL(o.newUrl);
    if (host.protocol !== "https:" || host.host !== new URL(known.page).host) out.push("новый адрес ведёт на другой сайт");
  } catch {
    out.push("новый адрес не читается");
  }
  return out;
}
