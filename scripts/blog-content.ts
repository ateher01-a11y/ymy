/**
 * SEO articles kept as files: content/blog/plan.tsv lists the topics, content/blog/{slug}/{lang}.json holds
 * one article per language. This module reads and checks them; scripts/blog-build.ts publishes them.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { FIGURE_TYPES, type Figure } from "../src/lib/blog-figures";

export const LANGS = ["en", "ru", "zh", "de", "es", "it", "fr", "tr", "ar", "pt"] as const;
export type Lang = (typeof LANGS)[number];
export const ROOT = join(process.cwd(), "content/blog");

/**
 * ru/en = old head keyword; query = the article's own (informational) main query in Russian ("DROP: reason" = the
 * topic is not published); langs = languages to publish (empty = all). Other languages take their query from keywords[0].
 */
export type Topic = { slug: string; cluster: string; ru: string; en: string; query?: string; langs?: string[]; drop?: boolean; dropReason?: string; index: number };
export type Article = { title: string; description: string; keywords: string[]; body: string; faq: { q: string; a: string }[]; figures: Figure[] };

/** Portal pages an article may link to (paths without the language prefix). */
export const LINK_PREFIXES = ["/catalog", "/search", "/products", "/suppliers", "/companies", "/rfq", "/logistics", "/freight", "/tools", "/incoterms", "/hs", "/exchanges", "/finance", "/insurance", "/ports", "/routes", "/countries", "/pricing", "/register", "/blog", "/faq", "/info", "/compare", "/track", "/schedules", "/check", "/developers", "/assistant", "/promos", "/brands", "/hits", "/novelties"];

export function readPlan(): Topic[] {
  const rows = readFileSync(join(ROOT, "plan.tsv"), "utf8").trim().split("\n").slice(1);
  return rows.map((r, index) => {
    const [slug, cluster, ru, en, query, langs] = r.split("\t");
    const drop = /^DROP/.test(query ?? "");
    return { slug, cluster, ru, en, query: drop ? undefined : query?.trim() || undefined, drop, dropReason: drop ? query.replace(/^DROP:\s*/, "") : undefined, langs: !drop && langs?.trim() ? langs.trim().split(/[ ,]+/) : undefined, index };
  });
}

export function readArticle(slug: string, lang: Lang): Article | null {
  const p = join(ROOT, slug, `${lang}.json`);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8")) as Article;
}

export function langsOnDisk(slug: string): string[] {
  const d = join(ROOT, slug);
  if (!existsSync(d)) return [];
  return readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
}

/** Readable text of a Markdown body: what a reader sees, without markup, links or figure marks. */
export function plainText(md: string) {
  return md
    .replace(/\[\[fig:\d+\]\]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/[*_>|`]/g, "")
    .replace(/^\s*[-:| ]+$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Body length limits in characters with spaces (Chinese counts characters, which carry more meaning each). */
export const LENGTH: Record<string, [number, number]> = { zh: [1300, 3200] };
const DEFAULT_LENGTH: [number, number] = [3000, 5600];

export function checkArticle(a: Article, lang: string): string[] {
  const errs: string[] = [];
  const [min, max] = LENGTH[lang] ?? DEFAULT_LENGTH;
  if (!a.title || a.title.length > 100) errs.push(`title missing or longer than 100 (${a.title?.length})`);
  if (!a.description || a.description.length < 70 || a.description.length > 220) errs.push(`description length ${a.description?.length} (70–220)`);
  if (!Array.isArray(a.keywords) || a.keywords.length < 3) errs.push("keywords: at least 3");
  const len = plainText(a.body ?? "").length;
  if (len < min || len > max) errs.push(`body ${len} chars (${min}–${max})`);
  if ((a.body.match(/^## /gm) ?? []).length < 3) errs.push("body: at least 3 ## sections");
  if (!Array.isArray(a.faq) || a.faq.length < 3 || a.faq.some((x) => !x.q || !x.a)) errs.push("faq: at least 3 {q, a}");
  if (!Array.isArray(a.figures) || a.figures.length < 2 || a.figures.length > 4) errs.push("figures: 2–4");
  a.figures?.forEach((f, i) => {
    if (!FIGURE_TYPES.includes(f.type as never)) errs.push(`figure ${i + 1}: unknown type ${f.type}`);
    if (!f.title) errs.push(`figure ${i + 1}: no title`);
    if (f.type === "steps" && !(f.steps?.length >= 3 && f.steps.every((x) => typeof x === "object" && x?.title))) errs.push(`figure ${i + 1}: steps need 3+ {title, text?}`);
    if (f.type === "bars" && !(f.bars?.length >= 2 && f.bars.every((b) => typeof b.value === "number" && b.label))) errs.push(`figure ${i + 1}: bars need 2+ {label, value:number}`);
    if (f.type === "compare" && !(f.columns?.length >= 2 && f.rows?.length >= 2 && f.rows.every((r) => Array.isArray(r.values)))) errs.push(`figure ${i + 1}: compare needs columns 2+ and rows 2+`);
    // columns[0] heads the row labels, so every row has one value per remaining column (extra values are not drawn).
    if (f.type === "compare" && f.rows?.some((r) => r.values?.length !== f.columns.length - 1)) errs.push(`figure ${i + 1}: compare: columns[0] heads the row labels, each row needs ${f.columns.length - 1} values`);
    if (f.type === "facts" && !(f.items?.length >= 2)) errs.push(`figure ${i + 1}: facts need 2+`);
    if (f.type === "route" && !(f.points?.length >= 2)) errs.push(`figure ${i + 1}: route needs 2+ points`);
    if (!a.body.includes(`[[fig:${i + 1}]]`)) errs.push(`body does not place [[fig:${i + 1}]]`);
  });
  for (const m of a.body.matchAll(/\]\(([^)]+)\)/g)) {
    const href = m[1];
    if (/^https?:/.test(href)) continue;
    if (!LINK_PREFIXES.some((p) => href === p || href.startsWith(p + "/") || href.startsWith(p + "?"))) errs.push(`link to unknown page ${href}`);
  }
  return errs;
}
