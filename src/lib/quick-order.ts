import { sheetRows, unzip } from "@/lib/xlsx";

export type QuickLine = { ref: string; qty: number };

const num = (s: string) => {
  const n = Number(String(s).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : NaN;
};

/**
 * Lines of "article; quantity" from pasted text (Excel cells copy as tab-separated), CSV or the first sheet of an .xlsx.
 * The article is the seller's SKU, the product's address on YMY, or its link. A header row is skipped.
 */
export function parseQuick(text: string): QuickLine[] {
  const out: QuickLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const cells = raw.split(/\t|;|,(?=\s*[\d.]+\s*$)|\s{2,}/).map((c) => c.trim().replace(/^"|"$/g, "")).filter(Boolean);
    if (cells.length === 0) continue;
    let ref = cells[0];
    let qty = cells.length > 1 ? num(cells[cells.length - 1]) : 1;
    if (cells.length === 1) {
      const m = /^(\S+)\s+([\d.,]+)$/.exec(ref);
      if (m) { ref = m[1]; qty = num(m[2]); }
    }
    if (!Number.isFinite(qty)) continue; // header row or a line without a number
    const link = /\/products\/([^/?#\s]+)/.exec(ref);
    out.push({ ref: link ? decodeURIComponent(link[1]) : ref, qty });
  }
  return out.slice(0, 500);
}

export function xlsxToText(buf: Buffer): string {
  const rows = sheetRows(unzip(buf));
  return rows.map((r) => Object.keys(r).sort((a, b) => a.length - b.length || a.localeCompare(b)).map((k) => r[k]).join("\t")).join("\n");
}
