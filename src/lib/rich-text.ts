/**
 * Product and company descriptions use a small text markup: "## " heading, "### " subheading (a question in
 * questions and answers), "- " list item, a blank line between paragraphs. Plain text without markup stays a
 * single paragraph with its line breaks.
 */
export type RichBlock = { kind: "h" | "sub" | "p"; text: string } | { kind: "ul"; items: string[] } | { kind: "table"; rows: string[][] };

export function parseRich(text: string): RichBlock[] {
  const out: RichBlock[] = [];
  for (const chunk of text.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    const s = chunk.trim();
    if (!s) continue;
    if (s.startsWith("### ")) out.push({ kind: "sub", text: s.slice(4).trim() });
    else if (s.startsWith("## ")) out.push({ kind: "h", text: s.slice(3).trim() });
    else if (s.split("\n").every((l) => l.trim().startsWith("- "))) out.push({ kind: "ul", items: s.split("\n").map((l) => l.trim().slice(2).trim()) });
    else if (s.split("\n").every((l) => l.trim().startsWith("|"))) {
      const rows = s.split("\n").map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      out.push({ kind: "table", rows: rows.filter((r) => !r.every((c) => /^:?-+:?$/.test(c))) });
    } else out.push({ kind: "p", text: s });
  }
  return out;
}

/** Text without markup, for meta tags and structured data. */
export function plainText(text: string): string {
  return parseRich(text)
    .map((b) => (b.kind === "ul" ? b.items.join("; ") : b.kind === "table" ? b.rows.map((r) => r.join(" ")).join("; ") : b.text))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first paragraph only: the position itself, without the type, supplier and Q&A blocks. */
export function leadText(text: string): string {
  const first = parseRich(text).find((b) => b.kind === "p");
  return first && first.kind === "p" ? first.text.replace(/\s+/g, " ") : plainText(text);
}

/** Questions and answers from the "### question" + paragraph pairs. */
export function faqPairs(text: string): [string, string][] {
  const blocks = parseRich(text);
  const out: [string, string][] = [];
  blocks.forEach((b, i) => {
    const next = blocks[i + 1];
    if (b.kind === "sub" && b.text.endsWith("?") && next?.kind === "p") out.push([b.text, next.text]);
  });
  return out;
}
