/** Files and pages as lines of text for the model, with the table's columns kept apart. No model is called here. */
import { cellText } from "../open-tariffs/net";
import { sheetNames, sheetRows, unzip } from "../xlsx";

export type Page = { name: string; lines: string[] };
const isZip = (b: Uint8Array) => b.length > 100 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
const isPdf = (b: Uint8Array) => Buffer.from(b.subarray(0, 1024)).includes("%PDF-");
export const squash = (s: string) => s.replace(/[\u00a0\u2007\u202f]/g, " ").replace(/\s+/g, " ").trim();

function sheets(files: Map<string, Buffer>, name: string): Page[] {
  return sheetNames(files).flatMap((sheet) => {
    try {
      const lines = sheetRows(files, sheet).map((r) => Object.entries(r).filter(([, v]) => v.trim()).map(([c, v]) => `${c}: ${squash(v)}`).join(" | ")).filter(Boolean);
      return lines.length ? [{ name: `${name}, ${sheet}`, lines }] : [];
    } catch {
      return [];
    }
  });
}

/** Text items of one height make a line; a wide gap between them is a new column. */
async function pdfPages(bytes: Uint8Array, name: string, maxPages: number): Promise<Page[]> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes)); // the reader takes the buffer away, so it gets a copy
  const out: Page[] = [];
  for (let p = 1; p <= Math.min(pdf.numPages, maxPages); p++) {
    const page = await pdf.getPage(p);
    const { items } = await page.getTextContent();
    const cells = items.flatMap((i) => ("str" in i && i.str.trim() ? [{ x: i.transform[4] as number, y: i.transform[5] as number, w: i.width, h: i.height, s: i.str }] : [])).sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: (typeof cells)[] = [];
    for (const c of cells) {
      const last = rows[rows.length - 1];
      if (last && Math.abs(last[0].y - c.y) < Math.max(3, c.h * 0.45)) last.push(c);
      else rows.push([c]);
    }
    const lines = rows.map((r) => {
      r.sort((a, b) => a.x - b.x);
      let s = "", end = 0;
      for (const c of r) {
        const gap = c.x - end;
        s += !s ? c.s : gap > Math.max(9, c.h) ? ` | ${c.s}` : gap > 1 ? ` ${c.s}` : c.s;
        end = c.x + c.w;
      }
      return squash(s);
    }).filter(Boolean);
    if (lines.length) out.push({ name: `${name}, стр. ${p}`, lines });
    page.cleanup();
  }
  await pdf.loadingTask.destroy();
  return out;
}

export function htmlLines(html: string): string[] {
  const t = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/[\r\n\t]+/g, " ").replace(/<\/t[dh]>\s*<t[dh]\b[^>]*>/gi, " | ").replace(/<(?:\/?(?:tr|p|div|li|ul|ol|h\d|table|section|article|header|footer|nav|option)|br)\b[^>]*>/gi, "\n");
  return t.split("\n").map((l) => squash(cellText(l)).replace(/^[|\s]+$/, "")).filter(Boolean);
}

const LINKED_FILE = /\.(?:pdf|xlsx?|zip|csv|docx?|json|xml)(?:$|\?)/i;
/** Links of a page: absolute address and the words of the link. */
export function pageLinks(html: string, base: string): { url: string; text: string; file: boolean }[] {
  const out = new Map<string, { url: string; text: string; file: boolean }>();
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"'#]+)[^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const u = new URL(m[1].replace(/&amp;/g, "&").trim(), base);
      if (/^https?:$/.test(u.protocol) && !out.has(u.href)) out.set(u.href, { url: u.href, text: squash(cellText(m[2])).slice(0, 120), file: LINKED_FILE.test(u.pathname) });
    } catch { /* not an address */ }
  }
  return [...out.values()];
}

/** Text of old Russian files is often in windows-1251, of Japanese pages in Shift JIS. */
export function decode(bytes: Uint8Array, type = ""): string {
  const head = Buffer.from(bytes.subarray(0, 2048)).toString("latin1");
  const named = /charset\s*=\s*["']?([\w-]+)/i.exec(type)?.[1] ?? /charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1];
  if (named) try { return new TextDecoder(named).decode(bytes); } catch { /* unknown name */ }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1251").decode(bytes); }
}

export async function filePages(bytes: Uint8Array, name: string, type = "", maxPages = 200): Promise<Page[]> {
  if (isPdf(bytes)) return pdfPages(bytes, name, maxPages);
  if (isZip(bytes)) {
    const files = unzip(Buffer.from(bytes));
    if (files.has("xl/workbook.xml")) return sheets(files, name);
    return [...files].filter(([, b]) => isZip(b)).flatMap(([n, b]) => { const f = unzip(b); return f.has("xl/workbook.xml") ? sheets(f, n) : []; });
  }
  const text = decode(bytes, type);
  if (/^\s*\[\s*\{/.test(text)) {
    try { return [{ name, lines: (JSON.parse(text) as unknown[]).map((x) => JSON.stringify(x)) }]; } catch { /* not JSON after all */ }
  }
  const lines = /<(?:html|table|body|div)\b/i.test(text.slice(0, 5000)) ? htmlLines(text) : text.split(/\r?\n/).map(squash).filter(Boolean);
  return lines.length ? [{ name, lines }] : [];
}

/** E-mails and phone numbers of people in a price list are not needed for prices and do not leave the server. */
export const withoutContacts = (s: string) => s.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[почта]").replace(/(?:\+\d{1,3}|\b8)[\s(-]*\(?\d{3,4}\)?[\s)-]*\d{2,3}[\s-]?\d{2}[\s-]?\d{2}\b/g, "[телефон]");

/** Lines that appeared and disappeared between two visits. */
export function textDiff(before: string, after: string): { added: string[]; removed: string[] } {
  const a = before.split("\n"), b = after.split("\n");
  const inA = new Set(a), inB = new Set(b);
  return { added: [...new Set(b.filter((l) => !inA.has(l)))], removed: [...new Set(a.filter((l) => !inB.has(l)))] };
}
