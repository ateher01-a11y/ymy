import { sheetRows, unzip } from "@/lib/xlsx";

export type QuickIssue = "noQty" | "zero" | "unclear" | "limit";
export type QuickLine = { line: number; ref: string; qty: number | null; issue?: QuickIssue };

export const QUICK_MAX = 500;

/**
 * A quantity as people write it: 1.5 and 1,5 are one and a half, "1 000" is a thousand, "1.234,5" and "1,234.5" follow
 * the last separator. "1,000" can be one or a thousand, so it is not guessed.
 */
export function parseQty(s: string): number | "unclear" | null {
  const v = s.replace(/[\s\u00a0\u202f']/g, "");
  if (!/^\d[\d.,]*$/.test(v)) return null;
  if (/^[1-9]\d{0,2},\d{3}$/.test(v)) return "unclear";
  const last = Math.max(v.lastIndexOf("."), v.lastIndexOf(","));
  const seps = v.match(/[.,]/g) ?? [];
  // Several separators: the last one is the decimal point only when it differs from the others.
  const decimal = last >= 0 && (seps.length === 1 || seps.filter((c) => c === v[last]).length === 1);
  const n = Number(decimal ? `${v.slice(0, last).replace(/[.,]/g, "")}.${v.slice(last + 1)}` : v.replace(/[.,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** The article and the quantity of one line. The table separator is found first, so a decimal comma never splits a number. */
function cellsOf(raw: string): string[] {
  const clean = (list: string[]) => list.map((c) => c.trim().replace(/^"|"$/g, "").trim()).filter(Boolean);
  if (raw.includes("\t")) return clean(raw.split("\t"));
  if (raw.includes(";")) return clean(raw.split(";"));
  if (/\S\s{2,}\S/.test(raw.trim())) return clean(raw.trim().split(/\s{2,}/));
  const m = /^(.+?),\s*("?\d[\d.,\s]*"?)$/.exec(raw.trim()) ?? /^(\S+)\s+(\d[\d.,\s]*)$/.exec(raw.trim());
  return m ? clean([m[1], m[2]]) : clean([raw]);
}

/**
 * Lines of "article; quantity" from pasted text (Excel cells copy as tab-separated), CSV or the first sheet of an .xlsx.
 * The article is the seller's SKU, the product's address on YMY, or its link. Every line gets an answer: a quantity
 * or the reason why it can't be used. Only a header row in the first line is skipped.
 */
export function parseQuick(text: string): QuickLine[] {
  const out: QuickLine[] = [];
  let first = true;
  text.split(/\r?\n/).forEach((raw, i) => {
    const cells = cellsOf(raw);
    if (!cells.length) return;
    const header = first;
    first = false;
    const link = /\/products\/([^/?#\s]+)/.exec(cells[0]);
    const ref = link ? decodeURIComponent(link[1]) : cells[0];
    const line = i + 1;
    if (out.length >= QUICK_MAX) return void out.push({ line, ref, qty: null, issue: "limit" });
    if (cells.length === 1) return void out.push({ line, ref, qty: 1 });
    const qty = parseQty(cells[cells.length - 1]);
    if (qty === "unclear") out.push({ line, ref, qty: null, issue: "unclear" });
    else if (qty == null) { if (!header) out.push({ line, ref, qty: null, issue: "noQty" }); }
    else if (qty <= 0) out.push({ line, ref, qty: null, issue: "zero" });
    else out.push({ line, ref, qty });
  });
  return out;
}

export function xlsxToText(buf: Buffer): string {
  const rows = sheetRows(unzip(buf));
  return rows.map((r) => Object.keys(r).sort((a, b) => a.length - b.length || a.localeCompare(b)).map((k) => r[k]).join("\t")).join("\n");
}
