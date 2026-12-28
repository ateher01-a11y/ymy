/**
 * Article illustrations drawn as SVG from data: covers, step diagrams, bar charts, comparison tables,
 * key-figure tiles and routes. Every label is in the article's language (Arabic is laid out right to left),
 * so one figure spec per language gives a picture search engines can read. Used by scripts/blog-build.ts.
 */

export type Figure =
  | { type: "steps"; title: string; steps: { title: string; text?: string }[] }
  | { type: "bars"; title: string; unit?: string; note?: string; bars: { label: string; value: number; display?: string }[] }
  | { type: "compare"; title: string; columns: string[]; rows: { label: string; values: string[] }[] }
  | { type: "facts"; title: string; items: { value: string; label: string }[] }
  | { type: "route"; title: string; mode?: "sea" | "rail" | "road" | "air" | "pipe"; points: { name: string; note?: string }[] };

export const FIGURE_TYPES = ["steps", "bars", "compare", "facts", "route"] as const;

const C = { navy: "#354369", brand: "#364f9d", dark: "#203883", sky: "#5fb2ff", tile: "#c4e2ff", light: "#edf6ff", line: "#d8dce7", muted: "#5c6b93", red: "#e41f19", white: "#ffffff" };
const FONT = "Inter, 'Segoe UI', Roboto, Arial, 'Noto Sans', 'Noto Sans Arabic', 'PingFang SC', 'Microsoft YaHei', sans-serif";
const W = 1200;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Rough advance width of a string at font size 1 (good enough to wrap lines in a fixed box). */
function width(s: string) {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x2e80 && c <= 0xffef) w += 1; // CJK and full-width
    else if (c >= 0x0600 && c <= 0x06ff) w += 0.5; // Arabic
    else if (ch === " ") w += 0.28;
    else if (/[A-ZА-ЯЁ0-9%]/.test(ch)) w += 0.66;
    else if (/[mwшщжмфыю]/i.test(ch)) w += 0.8;
    else if (/[iljtf.,:;'!|]/.test(ch)) w += 0.3;
    else w += 0.55;
  }
  return w;
}

/** Splits text into lines no wider than `max` px; CJK text breaks between any characters. */
export function wrap(text: string, size: number, max: number, maxLines = 99): string[] {
  const cjk = /[\u2e80-\uffef]/.test(text) && !/\s/.test(text.trim());
  const tokens = cjk ? [...text] : text.split(/(\s+)/).filter((x) => x !== "");
  const lines: string[] = [];
  let cur = "";
  for (const tok of tokens) {
    const next = cur + tok;
    if (cur && width(next.trim()) * size > max) {
      lines.push(cur.trim());
      cur = /^\s+$/.test(tok) ? "" : tok;
    } else cur = next;
  }
  if (cur.trim()) lines.push(cur.trim());
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S{0,12}$/, "") + "…";
    return kept;
  }
  return lines;
}

type Ctx = { rtl: boolean };
/** Mirrors an x coordinate for right-to-left languages. */
const X = (c: Ctx, x: number) => (c.rtl ? W - x : x);

function text(c: Ctx, x: number, y: number, s: string, o: { size: number; color?: string; weight?: number; anchor?: "start" | "middle" | "end" } = { size: 20 }) {
  const anchor = o.anchor ?? "start";
  return `<text x="${X(c, x)}" y="${y}" font-size="${o.size}" fill="${o.color ?? C.navy}"${o.weight ? ` font-weight="${o.weight}"` : ""} text-anchor="${anchor}">${esc(s)}</text>`;
}
function lines(c: Ctx, x: number, y: number, ls: string[], o: { size: number; color?: string; weight?: number; lh?: number; anchor?: "start" | "middle" | "end" }) {
  const lh = o.lh ?? Math.round(o.size * 1.3);
  return ls.map((l, i) => text(c, x, y + i * lh, l, o)).join("");
}
function rect(c: Ctx, x: number, y: number, w: number, h: number, fill: string, extra = "") {
  return `<rect x="${c.rtl ? W - x - w : x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`;
}
function svg(c: Ctx, h: number, title: string, inner: string, lang: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" lang="${lang}"${c.rtl ? ' direction="rtl"' : ""} font-family="${FONT}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>${inner}</svg>`;
}
function frame(c: Ctx, h: number, title: string, brand: string) {
  const tl = wrap(title, 34, W - 120, 2);
  return {
    top: 70 + tl.length * 44,
    out:
      rect(c, 0, 0, W, h, C.white) +
      rect(c, 0, 0, 12, h, C.brand) +
      lines(c, 60, 64, tl, { size: 34, weight: 700, color: C.dark, lh: 44 }) +
      text(c, W - 40, h - 22, brand, { size: 18, color: C.muted, anchor: "end", weight: 700 }),
  };
}

function steps(f: Extract<Figure, { type: "steps" }>, c: Ctx, lang: string, brand: string) {
  const items = f.steps.slice(0, 8).map((s) => ({ t: wrap(s.title, 26, 960, 2), d: s.text ? wrap(s.text, 21, 960, 3) : [] }));
  const heights = items.map((s) => 30 + s.t.length * 34 + s.d.length * 28 + 26);
  const head = wrap(f.title, 34, W - 120, 2).length * 44 + 100;
  const h = head + heights.reduce((a, b) => a + b, 0) + 50;
  const fr = frame(c, h, f.title, brand);
  let y = fr.top + 20;
  let out = fr.out;
  items.forEach((s, i) => {
    const hh = heights[i];
    out += rect(c, 60, y, W - 120, hh - 14, i % 2 ? C.white : C.light, ` stroke="${C.line}"`);
    out += `<circle cx="${X(c, 110)}" cy="${y + 44}" r="28" fill="${C.brand}"/>` + text(c, 110, y + 54, String(i + 1), { size: 28, color: C.white, weight: 700, anchor: "middle" });
    if (i < items.length - 1) out += `<line x1="${X(c, 110)}" y1="${y + 74}" x2="${X(c, 110)}" y2="${y + hh + 14}" stroke="${C.sky}" stroke-width="4" stroke-dasharray="6 6"/>`;
    out += lines(c, 165, y + 46, s.t, { size: 26, weight: 700, color: C.navy, lh: 34 });
    out += lines(c, 165, y + 46 + s.t.length * 34 + 6, s.d, { size: 21, color: C.muted, lh: 28 });
    y += hh;
  });
  return svg(c, h, f.title, out, lang);
}

function bars(f: Extract<Figure, { type: "bars" }>, c: Ctx, lang: string, brand: string) {
  const items = f.bars.slice(0, 12);
  const max = Math.max(...items.map((b) => Math.abs(b.value)), 1);
  const labels = items.map((b) => wrap(b.label, 21, 330, 2));
  const rowH = 64;
  const head = wrap(f.title, 34, W - 120, 2).length * 44 + 90;
  const h = head + items.length * rowH + (f.note ? 70 : 40) + (f.unit ? 30 : 0);
  const fr = frame(c, h, f.title, brand);
  let out = fr.out;
  let y = fr.top + 10;
  if (f.unit) { out += text(c, 60, y + 10, f.unit, { size: 19, color: C.muted }); y += 30; }
  const x0 = 420, span = W - x0 - 190;
  items.forEach((b, i) => {
    const w = Math.max(6, Math.round((Math.abs(b.value) / max) * span));
    const yy = y + i * rowH;
    out += lines(c, 60, yy + (labels[i].length > 1 ? 24 : 36), labels[i], { size: 21, color: C.navy, lh: 25 });
    out += rect(c, x0, yy + 12, span, 36, C.light);
    out += rect(c, x0, yy + 12, w, 36, i === 0 ? C.brand : i % 2 ? C.sky : C.tile);
    out += text(c, x0 + w + 14, yy + 38, b.display ?? new Intl.NumberFormat(lang).format(b.value), { size: 22, weight: 700, color: C.dark });
  });
  if (f.note) out += lines(c, 60, h - 60, wrap(f.note, 18, W - 300, 2), { size: 18, color: C.muted, lh: 22 });
  return svg(c, h, f.title, out, lang);
}

function compare(f: Extract<Figure, { type: "compare" }>, c: Ctx, lang: string, brand: string) {
  const cols = f.columns.slice(0, 5);
  const rows = f.rows.slice(0, 12);
  const firstW = cols.length > 3 ? 280 : 340;
  const colW = Math.floor((W - 120 - firstW) / Math.max(cols.length - 1, 1));
  const size = 20, lh = 25;
  const headCells = cols.map((col, i) => wrap(col, size, (i === 0 ? firstW : colW) - 28, 3));
  const headH = Math.max(...headCells.map((x) => x.length)) * lh + 26;
  const cells = rows.map((r) => [wrap(r.label, size, firstW - 28, 4), ...cols.slice(1).map((_, j) => wrap(r.values[j] ?? "—", size, colW - 28, 4))]);
  const rowHs = cells.map((r) => Math.max(...r.map((x) => x.length)) * lh + 24);
  const top0 = wrap(f.title, 34, W - 120, 2).length * 44 + 90;
  const h = top0 + headH + rowHs.reduce((a, b) => a + b, 0) + 60;
  const fr = frame(c, h, f.title, brand);
  let out = fr.out;
  let y = fr.top + 10;
  const colX = (i: number) => (i === 0 ? 60 : 60 + firstW + (i - 1) * colW);
  const colWidth = (i: number) => (i === 0 ? firstW : colW);
  out += rect(c, 60, y, W - 120, headH, C.navy);
  headCells.forEach((ls, i) => (out += lines(c, colX(i) + 14, y + 32, ls, { size, weight: 700, color: C.white, lh })));
  y += headH;
  cells.forEach((r, ri) => {
    out += rect(c, 60, y, W - 120, rowHs[ri], ri % 2 ? C.white : C.light, ` stroke="${C.line}"`);
    r.forEach((ls, i) => {
      if (i > 0) out += rect(c, colX(i), y, 1, rowHs[ri], C.line);
      out += lines(c, colX(i) + 14, y + 32, ls, { size, weight: i === 0 ? 700 : undefined, color: i === 0 ? C.navy : C.dark, lh });
      void colWidth;
    });
    y += rowHs[ri];
  });
  return svg(c, h, f.title, out, lang);
}

function facts(f: Extract<Figure, { type: "facts" }>, c: Ctx, lang: string, brand: string) {
  const items = f.items.slice(0, 9);
  const per = items.length <= 4 ? 2 : 3;
  const tileW = Math.floor((W - 120 - (per - 1) * 24) / per);
  const vals = items.map((it) => wrap(it.value, 44, tileW - 48, 2));
  const labs = items.map((it) => wrap(it.label, 21, tileW - 48, 3));
  const tileH = Math.max(...items.map((_, i) => vals[i].length * 52 + labs[i].length * 27)) + 60;
  const nRows = Math.ceil(items.length / per);
  const top0 = wrap(f.title, 34, W - 120, 2).length * 44 + 90;
  const h = top0 + nRows * (tileH + 24) + 40;
  const fr = frame(c, h, f.title, brand);
  let out = fr.out;
  items.forEach((_, i) => {
    const col = i % per, row = Math.floor(i / per);
    const x = 60 + col * (tileW + 24), y = fr.top + 10 + row * (tileH + 24);
    out += rect(c, x, y, tileW, tileH, i % 3 === 0 ? C.light : i % 3 === 1 ? "#f4f8ff" : C.white, ` stroke="${C.tile}" stroke-width="2"`);
    out += rect(c, x, y, 8, tileH, i % 2 ? C.sky : C.brand);
    out += lines(c, x + 30, y + 58, vals[i], { size: 44, weight: 800, color: C.brand, lh: 52 });
    out += lines(c, x + 30, y + 58 + vals[i].length * 52, labs[i], { size: 21, color: C.navy, lh: 27 });
  });
  return svg(c, h, f.title, out, lang);
}

const ICON: Record<string, string> = {
  sea: "M-22 4 h44 l-8 12 h-28 z M-12 4 v-14 h18 v14 M-4 -10 v-8 h8 v8",
  rail: "M-20 -14 h40 v24 h-40 z M-14 -8 h10 v8 h-10 z M4 -8 h10 v8 h-10 z M-14 16 a4 4 0 1 0 0.1 0 M14 16 a4 4 0 1 0 0.1 0",
  road: "M-22 -10 h26 v22 h-26 z M4 -2 h12 l6 8 v6 h-18 z M-14 16 a4 4 0 1 0 0.1 0 M12 16 a4 4 0 1 0 0.1 0",
  air: "M-22 0 l44 -4 l0 8 z M-4 -2 l-8 -16 h6 l12 16 M-4 2 l-8 16 h6 l12 -16",
  pipe: "M-22 -6 h44 v12 h-44 z M-10 -10 v20 M10 -10 v20",
};

function route(f: Extract<Figure, { type: "route" }>, c: Ctx, lang: string, brand: string) {
  const pts = f.points.slice(0, 6);
  const n = pts.length;
  const gap = n > 1 ? (W - 240) / (n - 1) : 0;
  const names = pts.map((p) => wrap(p.name, 22, Math.min(gap || 400, 260) - 10, 2));
  const notes = pts.map((p) => (p.note ? wrap(p.note, 18, Math.min(gap || 400, 260) - 10, 4) : []));
  const below = Math.max(...names.map((x, i) => x.length * 28 + notes[i].length * 23));
  const top0 = wrap(f.title, 34, W - 120, 2).length * 44 + 90;
  const h = top0 + 150 + below + 50;
  const fr = frame(c, h, f.title, brand);
  let out = fr.out;
  const y = fr.top + 70;
  out += `<line x1="${X(c, 120)}" y1="${y}" x2="${X(c, 120 + gap * (n - 1))}" y2="${y}" stroke="${C.sky}" stroke-width="8" stroke-linecap="round"/>`;
  for (let i = 0; i < n - 1; i++) {
    const mx = X(c, 120 + gap * (i + 0.5));
    out += `<g transform="translate(${mx} ${y - 38})"><circle r="26" fill="${C.white}" stroke="${C.sky}" stroke-width="3"/><path d="${ICON[f.mode ?? "sea"]}" fill="none" stroke="${C.brand}" stroke-width="3" stroke-linejoin="round" transform="scale(0.8)"/></g>`;
  }
  pts.forEach((_, i) => {
    const x = 120 + gap * i;
    out += `<circle cx="${X(c, x)}" cy="${y}" r="18" fill="${i === 0 || i === n - 1 ? C.brand : C.white}" stroke="${C.brand}" stroke-width="5"/>`;
    out += lines(c, x, y + 58, names[i], { size: 22, weight: 700, color: C.dark, lh: 28, anchor: "middle" });
    out += lines(c, x, y + 58 + names[i].length * 28 + 4, notes[i], { size: 18, color: C.muted, lh: 23, anchor: "middle" });
  });
  return svg(c, h, f.title, out, lang);
}

export function renderFigure(f: Figure, lang: string, brand: string) {
  const c: Ctx = { rtl: lang === "ar" };
  switch (f.type) {
    case "steps": return steps(f, c, lang, brand);
    case "bars": return bars(f, c, lang, brand);
    case "compare": return compare(f, c, lang, brand);
    case "facts": return facts(f, c, lang, brand);
    case "route": return route(f, c, lang, brand);
  }
}

const COVER_ART: Record<string, string> = {
  // oil: tank farm and a drop
  oil: `<g opacity="0.22" fill="#fff"><rect x="760" y="360" width="150" height="170" rx="10"/><ellipse cx="835" cy="360" rx="75" ry="20"/><rect x="930" y="300" width="190" height="230" rx="12"/><ellipse cx="1025" cy="300" rx="95" ry="24"/><rect x="700" y="528" width="460" height="10"/></g><path d="M1030 90 C1030 90 960 180 960 225 a70 70 0 0 0 140 0 C1100 180 1030 90 1030 90z" fill="#5fb2ff" opacity="0.55"/>`,
  // industry: beams and a gear
  industry: `<g opacity="0.22" fill="#fff"><rect x="720" y="440" width="420" height="26"/><rect x="720" y="500" width="420" height="26"/><rect x="760" y="380" width="26" height="160"/><rect x="1074" y="380" width="26" height="160"/></g><g transform="translate(1000 210)" fill="#5fb2ff" opacity="0.55"><circle r="70"/><g>${Array.from({ length: 8 }, (_, i) => `<rect x="-14" y="-96" width="28" height="34" transform="rotate(${i * 45})"/>`).join("")}</g><circle r="28" fill="#203883"/></g>`,
  // trade: globe with routes
  trade: `<g transform="translate(980 300)"><circle r="190" fill="none" stroke="#fff" stroke-opacity="0.25" stroke-width="3"/><ellipse rx="80" ry="190" fill="none" stroke="#fff" stroke-opacity="0.2" stroke-width="3"/><ellipse rx="190" ry="70" fill="none" stroke="#fff" stroke-opacity="0.2" stroke-width="3"/><path d="M-150 60 Q0 -160 150 -40" fill="none" stroke="#5fb2ff" stroke-width="6" stroke-dasharray="14 10"/><circle cx="-150" cy="60" r="12" fill="#5fb2ff"/><circle cx="150" cy="-40" r="12" fill="#e41f19"/></g>`,
};

/** 1200×630 cover: title on the brand gradient, section label and a drawing for the topic group. */
export function renderCover(o: { title: string; label: string; cluster: string; lang: string; brand: string }) {
  const c: Ctx = { rtl: o.lang === "ar" };
  const H = 630;
  const size = o.title.length > 70 ? 44 : 52;
  const tl = wrap(o.title, size, 640, 5);
  const lh = Math.round(size * 1.2);
  const y0 = 200 + Math.max(0, (4 - tl.length) * lh) / 2;
  const art = COVER_ART[o.cluster] ?? COVER_ART.trade;
  const inner =
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.dark}"/><stop offset="1" stop-color="${C.brand}"/></linearGradient></defs>` +
    `<rect width="${W}" height="${H}" fill="url(#g)"/>` +
    `<g${c.rtl ? ` transform="translate(${W} 0) scale(-1 1)"` : ""}>${art}</g>` +
    rect(c, 60, 70, Math.min(560, Math.round(width(o.label) * 22) + 44), 44, C.sky) +
    text(c, 82, 100, o.label, { size: 22, weight: 700, color: C.dark }) +
    lines(c, 60, y0, tl, { size, weight: 800, color: C.white, lh }) +
    rect(c, 60, H - 82, 60, 6, C.red) +
    text(c, 60, H - 40, o.brand, { size: 26, weight: 800, color: C.white });
  return svg(c, H, o.title, inner, o.lang);
}
