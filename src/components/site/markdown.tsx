import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Small Markdown renderer for blog articles: ## and ### headings (with anchors), paragraphs, bullet and
 * numbered lists, tables, > callouts, pictures, **bold**, *italic* and links. Links to portal pages are
 * written without a language ("/catalog?q=…") and get the reader's language here. No raw HTML is passed through.
 */

export type Heading = { id: string; text: string; level: 2 | 3 };

export function anchorId(text: string, i: number) {
  const base = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60);
  return base ? `${base}` : `s${i}`;
}

/** Headings of a Markdown text, for the table of contents. */
export function headings(md: string): Heading[] {
  const out: Heading[] = [];
  const seen = new Set<string>();
  md.split("\n").forEach((l, i) => {
    const m = /^(##|###)\s+(.+)$/.exec(l.trim());
    if (!m) return;
    let id = anchorId(m[2], i);
    while (seen.has(id)) id += "-1";
    seen.add(id);
    out.push({ id, text: inlinePlain(m[2]), level: m[1].length as 2 | 3 });
  });
  return out;
}

const inlinePlain = (s: string) => s.replace(/\*\*|__|\*|_/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

function href(url: string, lang: string) {
  if (/^https?:\/\//.test(url)) return { url, external: true };
  if (url.startsWith("/") && !/^\/(en|ru|zh|de|es|it|fr|tr|ar|pt)(\/|$)/.test(url)) return { url: `/${lang}${url}`, external: false };
  return { url, external: false };
}

/** Inline markup: links, bold, italic. `live`: articles that are out, null = all. */
function inline(s: string, lang: string, key: string, live: Set<string> | null): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0, m: RegExpExecArray | null, n = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const k = `${key}-${n++}`;
    const blogSlug = m[1] !== undefined ? /^\/blog\/([^/?#]+)/.exec(m[2])?.[1] : undefined;
    if (blogSlug && live && !live.has(blogSlug)) {
      // An article that is not out yet: keep the words, drop the link (no 404s while articles are scheduled).
      out.push(m[1]);
    } else if (m[1] !== undefined) {
      const h = href(m[2], lang);
      out.push(h.external
        ? <a key={k} href={h.url} rel="noopener nofollow" target="_blank" className="text-brand underline underline-offset-2 hover:text-brand-dark">{m[1]}</a>
        : <Link key={k} href={h.url} className="text-brand underline underline-offset-2 hover:text-brand-dark">{m[1]}</Link>);
    } else if (m[3] !== undefined) out.push(<strong key={k} className="font-semibold text-navy">{inline(m[3], lang, k, live)}</strong>);
    else if (m[4] !== undefined) out.push(<em key={k}>{m[4]}</em>);
    last = re.lastIndex;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function Markdown({ md, lang, liveSlugs }: { md: string; lang: string; liveSlugs?: string[] }) {
  const live = liveSlugs ? new Set(liveSlugs) : null;
  const lines = md.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  const ids = headings(md);
  let h = 0;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { i++; continue; }
    const key = `b${i}`;
    const hm = /^(##|###)\s+(.+)$/.exec(t);
    if (hm) {
      const id = ids[h++]?.id;
      blocks.push(hm[1] === "##"
        ? <h2 key={key} id={id} className="scroll-mt-24 pt-4 text-[24px] font-semibold leading-snug text-navy sm:text-[26px]">{inline(hm[2], lang, key, live)}</h2>
        : <h3 key={key} id={id} className="scroll-mt-24 pt-2 text-[20px] font-semibold leading-snug text-navy">{inline(hm[2], lang, key, live)}</h3>);
      i++;
      continue;
    }
    const img = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(t);
    if (img) {
      blocks.push(
        <figure key={key} className="my-2">
          <img src={img[2]} alt={img[1]} loading="lazy" className="w-full border border-line bg-white" />
          {img[1] && <figcaption className="mt-2 text-sm text-muted">{img[1]}</figcaption>}
        </figure>,
      );
      i++;
      continue;
    }
    if (t.startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++].trim());
      const body = rows.filter((r) => !/^\|?\s*:?-{2,}/.test(r));
      const [head, ...rest] = body.map(cells);
      blocks.push(
        <div key={key} className="overflow-x-auto">
          <table className="w-full border-collapse text-[15px]">
            <thead><tr>{head.map((c, j) => <th key={j} className="border border-line bg-navy px-3 py-2 text-start font-semibold text-white">{inline(c, lang, `${key}h${j}`, live)}</th>)}</tr></thead>
            <tbody>{rest.map((r, ri) => <tr key={ri} className={ri % 2 ? "bg-white" : "bg-tile-light"}>{r.map((c, j) => <td key={j} className="border border-line px-3 py-2 align-top">{inline(c, lang, `${key}${ri}${j}`, live)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^[-*]\s+/.test(t) || /^\d+[.)]\s+/.test(t)) {
      const ordered = /^\d/.test(t);
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\d+[.)]\s+/ : /^[-*]\s+/).test(lines[i].trim())) items.push(lines[i++].trim().replace(/^([-*]|\d+[.)])\s+/, ""));
      const cls = "space-y-2 ps-6 marker:text-brand";
      blocks.push(ordered
        ? <ol key={key} className={`list-decimal ${cls}`}>{items.map((x, j) => <li key={j}>{inline(x, lang, `${key}${j}`, live)}</li>)}</ol>
        : <ul key={key} className={`list-disc ${cls}`}>{items.map((x, j) => <li key={j}>{inline(x, lang, `${key}${j}`, live)}</li>)}</ul>);
      continue;
    }
    if (t.startsWith(">")) {
      const q: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) q.push(lines[i++].trim().replace(/^>\s?/, ""));
      blocks.push(<aside key={key} className="border-s-4 border-brand bg-tile-light px-5 py-4 text-navy">{inline(q.join(" "), lang, key, live)}</aside>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,3}\s|[-*]\s|\d+[.)]\s|\||>|!\[)/.test(lines[i].trim())) para.push(lines[i++].trim());
    if (!para.length) { para.push(t); i++; }
    blocks.push(<p key={key}>{inline(para.join(" "), lang, key, live)}</p>);
  }
  return <>{blocks}</>;
}

/** True when a body is Markdown (new articles) rather than the old plain paragraphs. */
export const isMarkdown = (s: string) => /^(##\s|!\[|\|)/m.test(s);
