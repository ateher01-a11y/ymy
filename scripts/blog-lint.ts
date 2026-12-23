/**
 * Control agent, formal part: checks an article against content/blog/WRITING.md (the writing skill).
 * Errors block publication; warnings are shown for the editor. Measures are approximations of what Advego and
 * Text.ru report (their formulas are closed), so the "water" here is our own proxy, not the Advego number.
 *
 *   npx tsx scripts/blog-lint.ts [--only=slug,…] [--lang=ru] [--json]
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LANGS, ROOT, plainText, readArticle, readPlan, type Article } from "./blog-content";

export type Lint = { errors: string[]; warnings: string[]; stats: Record<string, number | string> };
type Ext = Article & { metaTitle?: string; sources?: { title: string; url: string }[] };

const STOP_RU = new Set(
  "а без более бы был была были было быть в вам вас весь во вот все всего всех вы где да даже для до его ее её если есть еще ещё же за здесь и из или им их к как ко когда кто ли либо между меня мне может мы на над надо наш не него нее неё нет ни них но ну о об однако он она они оно от очень по под при про с со так также такой там те тем то того тоже той только том ту тут ты у уже хотя чего чей чем что чтобы чье чья эта эти это этого этой этом этот эту я свой своя свои своё свое который которая которые которое которых которой котором можно нужно нельзя будет будут сам сама само сами себя себе раз где-то тоже всё ведь вообще именно просто ещё лишь почти чуть уж обычно часто иногда всегда никогда очень весьма достаточно довольно также поэтому потому затем потом тогда сейчас теперь здесь тут там туда сюда".split(" "),
);
const STOP_EN = new Set(
  "a an the and or but if then so of to in on at by for with from as is are was were be been being it its this that these those there here which who whom whose what when where why how not no do does did have has had can could will would should may might must shall you your we our they their he she his her them us i me my also just very really quite rather only even still more most much many such than too".split(" "),
);

const BANNED_RU = [
  "в современном мире", "на сегодняшний день", "не секрет, что", "стоит отметить", "следует отметить", "важно отметить", "важно понимать",
  "давайте разбер", "рассмотрим подробнее", "в этой статье", "подводя итог", "в заключение", "таким образом", "играет важную роль", "играет ключевую роль",
  "играет решающую роль", "неотъемлемой частью", "ключевой фактор", "широкий спектр", "комплексный подход", "эффективное решение", "позволяет оптимизировать",
  "открывает новые возможности", "безусловно", "по сути", "на самом деле", "эксперты считают", "исследования показывают", "как показывает практика",
  "надеемся, статья", "в наше время", "можно с уверенностью", "является залогом", "осуществля", "посредством", "в целях ", "данный ", "данная ", "данное ", "данные о ",
];
const BANNED_EN = [
  "in today's", "it's important to note", "it is important to note", "it's worth noting", "it is worth noting", "let's dive", "delve", "in conclusion",
  "plays a key role", "plays a vital role", "plays a crucial role", "testament", "landscape", "navigate the", "unlock", "leverage", "seamless", "robust",
  "game-changer", "whether you're", "experts agree", "studies show", "cutting-edge", "in the realm", "ever-evolving",
];
/** Claims about the portal that contradict content/platform-facts.md. */
const FALSE_CLAIMS = /безопасн\S* сделк|эскроу|escrow|safe deal|secure deal|treuhand|séquestre|garantía de pago|deposito a garanzia|conta de garantia|emanet hesab|托管|担保交易|حساب ضمان/i;
/** Commercial words, matched on whole words (JS \b does not work for Cyrillic). */
const COMMERCIAL_RU: Record<string, RegExp> = { цена: /^цен(а|ы|е|у|ой|ам|ами|ах|овой|овая|овые|овых|овую|ового|ообразовани\p{L}*)?$/u, стоимость: /^стоимост/u, купить: /^(купи|покуп|закуп)\p{L}*/u, оптом: /^опт(ом|а|у|е|ов\p{L}*)?$/u, дешево: /^(дешев|недорог|дешёв)/u };
const COMMERCIAL_EN: Record<string, RegExp> = { price: /^pric(e|es|ed|ing)$/, cost: /^costs?$/, buy: /^(buy|buys|buying|bought)$/, wholesale: /^wholesale$/, cheap: /^cheap/ };

/** Lower case that keeps Turkish İ as i (JS turns it into i + a dot). */
const lower = (s: string) => s.replace(/İ/g, "i").toLowerCase();
const words = (s: string) => lower(s).match(/[\p{L}\p{N}][\p{L}\p{N}\-]*/gu) ?? [];
const stem = (w: string, lang: string) => (lang === "ru" ? w.slice(0, Math.max(4, Math.min(w.length, w.length > 7 ? w.length - 3 : w.length - 2))) : w.replace(/(ing|es|s|ed)$/, ""));
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

/** Languages measured in characters: a title or description is about half as long as in Latin script. */
const CJK = new Set(["zh", "ja", "ko"]);

function sentences(text: string, lang: string) {
  if (CJK.has(lang)) return text.split(/[。！？]/).map((s) => s.trim()).filter(Boolean);
  return text
    .replace(/\b(т\.\s?е|т\.\s?д|т\.\s?п|г|гг|см|руб|тыс|млн|млрд|e\.g|i\.e|etc|No|vs)\./g, "$1")
    .replace(/(\d)\.(\d)/g, "$1,$2")
    // Arabic has no capitals: any Arabic letter can start a sentence after . ! ? or ؟
    .split(/(?<=[.!?…؟])\s+(?=[\p{Lu}\d«"(\p{Script=Arabic}])/u)
    .map((s) => s.trim())
    .filter((s) => words(s).length > 0);
}

/** Prose of the body: paragraphs that are not headings, lists, tables, quotes or figure marks. */
function prose(md: string) {
  return md.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !/^(#|\[\[fig|\||- |\* |\d+\. |>)/.test(p));
}

export function lintArticle(a: Ext, lang: string, ctx: { query?: string; siblings?: Set<string>; plain?: boolean } = {}): Lint {
  const E: string[] = [];
  const W: string[] = [];
  const body = a.body ?? "";
  const text = plainText(body);
  const lc = lower(text);
  const ws = words(text);
  const nWords = ws.length || 1;
  const stats: Record<string, number | string> = { chars: text.length, words: ws.length };
  const cyr = lang === "ru";
  const en = lang === "en";

  // --- titles and meta
  const h1 = a.title ?? "";
  // Baidu shows about 30 Chinese characters of a title and 80 of a description.
  const cjk = CJK.has(lang);
  const [h1Min, h1Max, mtMin, mtMax, dMin, dMax] = cjk ? [10, 40, 18, 35, 50, 100] : [25, 75, 45, 65, 110, 190];
  if (h1.length < h1Min || h1.length > h1Max) E.push(`H1 (title) ${h1.length} chars, need ${h1Min}–${h1Max}`);
  if (/[?!]$|:\s/.test(h1)) W.push("H1 ends with ?/! or has a colon slogan: make it a plain article title");
  if (!a.metaTitle) E.push(`metaTitle missing (page <title>, ${mtMin}–${mtMax} chars, different from H1)`);
  else {
    if (a.metaTitle.length < mtMin || a.metaTitle.length > mtMax) E.push(`metaTitle ${a.metaTitle.length} chars, need ${mtMin}–${mtMax}`);
    if (lower(a.metaTitle.trim()) === lower(h1.trim())) E.push("metaTitle equals H1");
  }
  const d = a.description ?? "";
  if (d.length < dMin || d.length > dMax) E.push(`description ${d.length} chars, need ${dMin}–${dMax}`);
  if (d.split(",").length > 5) W.push("description looks like a keyword list");

  // --- main query
  const q = lower(ctx.query ?? a.keywords?.[0] ?? "").trim();
  stats.query = q;
  if (q && cjk) {
    // No word boundaries in Chinese: the query is checked as one string.
    const exact = lc.split(q).length - 1;
    stats.exactQuery = exact;
    if (exact < 1) E.push(`main query "${q}" not in the text`);
    if (exact > 4) E.push(`main query "${q}" exactly ${exact} times, max 4`);
    if (!lower(plainText(body.split(/\n\s*\n/)[0] ?? "")).includes(q)) E.push("main query not in the first paragraph");
    if (a.metaTitle && !lower(a.metaTitle).includes(q)) E.push("main query not in metaTitle");
    const h2 = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => lower(m[1]));
    if (h2.filter((h) => h.includes(q)).length < 1) E.push("main query in no H2");
  }
  if (q && !cjk) {
    // A question query ("как проверить …") is counted without its question word: "Проверить … можно так".
    const core = q.replace(/^(как|какой|какие|что|чем|сколько|где|почему|how to|how|what|which|why)\s+/, "");
    const exact = lc.split(core).length - 1;
    stats.exactQuery = exact;
    if (exact < 1) E.push(`main query "${core}" not in the text`);
    if (exact > 3) E.push(`main query "${core}" exactly ${exact} times, max 3`);
    const first = lower(plainText(body.split(/\n\s*\n/)[0] ?? ""));
    const qStems = words(q).filter((w) => !(cyr ? STOP_RU : STOP_EN).has(w)).map((w) => stem(w, lang));
    if (!qStems.every((s) => first.includes(s))) E.push("main query (its words) not in the first paragraph");
    // The page <title> is what the search result shows: it carries the main query too.
    if (a.metaTitle && !qStems.every((s) => lower(a.metaTitle!).includes(s))) W.push("main query (its words) not in metaTitle");
    const h2 = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => lower(m[1]));
    const withQ = h2.filter((h) => qStems.filter((s) => h.includes(s)).length >= Math.min(2, qStems.length)).length;
    stats.h2WithQuery = `${withQ}/${h2.length}`;
    if (withQ < 2) E.push(`main query words in ${withQ} of ${h2.length} H2, need at least 2`);
    if (withQ > Math.max(3, Math.ceil(h2.length / 2))) E.push(`main query words in ${withQ} of ${h2.length} H2: over-optimised, keep them in 2–3`);
    if (h2.filter((h) => h.includes(q)).length > 2) E.push("exact main query in more than 2 H2");
  }

  // --- headings
  const heads = [...body.matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) => m[1]);
  if (heads.length < 4 || heads.length > 9) W.push(`${heads.length} headings, usually 4–7 H2`);
  if (heads.filter((h) => h.trim().endsWith("?")).length > heads.length / 2) E.push("most headings are questions");
  if (heads.filter((h) => /:\s/.test(h)).length > 1) W.push("more than one colon-style heading");
  if (/^#\s/m.test(body)) E.push("body has an H1 (#): the page H1 is the title");

  // --- commercial words and repetition
  const com = cyr ? COMMERCIAL_RU : en ? COMMERCIAL_EN : {};
  const allWords = [...ws, ...words(heads.join(" "))];
  for (const [k, re] of Object.entries(com)) {
    const n = allWords.filter((w) => re.test(w)).length;
    stats[`w_${k}`] = n;
    if (n > 7) E.push(`"${k}" and its forms ${n} times, max 7`);
  }
  if (!CJK.has(lang) && lang !== "ar") {
    const stop = cyr ? STOP_RU : STOP_EN;
    const freq = new Map<string, number>();
    for (const w of ws) if (w.length > 3 && !stop.has(w) && !/^\d/.test(w)) freq.set(stem(w, lang), (freq.get(stem(w, lang)) ?? 0) + 1);
    const top = [...freq.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3);
    const nausea = Math.sqrt(top[0]?.[1] ?? 0);
    stats.nausea = Number(nausea.toFixed(2));
    stats.topWords = top.map(([w, n]) => `${w}…×${n}`).join(", ");
    if (nausea > 4.5) E.push(`classic nausea ${nausea.toFixed(1)} (word "${top[0][0]}…" ×${top[0][1]}), max 4.5`);
    const per1000 = (top[0]?.[1] ?? 0) / (text.length / 1000);
    if (per1000 > 3.5) E.push(`"${top[0][0]}…" ${per1000.toFixed(1)} times per 1000 chars`);
    if (cyr || en) {
      const water = ws.filter((w) => stop.has(w)).length / nWords;
      stats.waterProxy = Number((water * 100).toFixed(1));
      // Our proxy counts function words only; Advego also counts filler phrases, so its "water" is higher.
      if (water > 0.4) W.push(`function-word share ${(water * 100).toFixed(0)}% (proxy for water; check Advego ≤ 60%)`);
    }
  }

  // --- banned phrases, false claims, dashes
  const banned = (cyr ? BANNED_RU : en ? BANNED_EN : []).filter((p) => lc.includes(p));
  if (banned.length) E.push(`banned phrases: ${banned.join("; ")}`);
  const all = `${body}\n${a.description}\n${(a.faq ?? []).map((f) => f.q + " " + f.a).join("\n")}\n${JSON.stringify(a.figures ?? [])}`;
  if (FALSE_CLAIMS.test(all)) E.push("mentions escrow / safe deal: not available on the portal (content/platform-facts.md)");
  if (/(не|not) (просто|только|just|only)\b[^.]{1,60}\b(а|но и|but)\b/i.test(text)) W.push('"не просто X, а Y" / "not just X but Y" pattern');
  const dashes = count(text, /\s—\s/g);
  stats.dashes = dashes;
  if (cyr && dashes > Math.max(3, nWords / 250)) E.push(`${dashes} dashes, use them only where grammar needs (max ${Math.max(3, Math.round(nWords / 250))})`);
  if (!cyr && dashes > 1) E.push(`${dashes} em dashes: avoid them in ${lang}`);
  if (/\*\*[^*]{0,60}\*\*/.test(body) && count(body, /\*\*[^*]+\*\*/g) > nWords / 150) W.push("too much bold");

  // --- rhythm (not for Chinese: no word spacing)
  if (!CJK.has(lang)) {
    const ps = prose(body);
    const sents = ps.flatMap((p) => sentences(plainText(p), lang));
    const lens = sents.map((s) => words(s).length);
    const n = lens.length || 1;
    const mean = lens.reduce((x, y) => x + y, 0) / n;
    const sd = Math.sqrt(lens.reduce((x, y) => x + (y - mean) ** 2, 0) / n);
    const cv = sd / (mean || 1);
    const short5 = lens.filter((l) => l <= 5).length / n;
    const long20 = lens.filter((l) => l >= 20).length / n;
    let run = 0, maxRun = 0;
    for (const l of lens) { run = l <= 7 ? run + 1 : 0; maxRun = Math.max(maxRun, run); }
    const single = ps.filter((p) => sentences(plainText(p), lang).length === 1).length / (ps.length || 1);
    Object.assign(stats, { sentences: n, meanLen: Number(mean.toFixed(1)), cv: Number(cv.toFixed(2)), short5: Math.round(short5 * 100), long20: Math.round(long20 * 100), shortRun: maxRun, oneSentenceParas: Math.round(single * 100) });
    if (mean < 10 || mean > 24) E.push(`mean sentence ${mean.toFixed(1)} words, need 10–24`);
    if (cv < 0.4 || cv > 0.9) E.push(`sentence length variation ${cv.toFixed(2)}, need 0.40–0.90`);
    if (short5 > 0.12) E.push(`${Math.round(short5 * 100)}% sentences of ≤5 words, max 12% (chopped text reads as AI)`);
    if (maxRun >= 3) E.push(`${maxRun} short sentences (≤7 words) in a row`);
    if (long20 < 0.12) E.push(`only ${Math.round(long20 * 100)}% sentences of 20+ words, need 12%+`);
    if (single > 0.25) E.push(`${Math.round(single * 100)}% one-sentence paragraphs, max 25%`);
  }

  // --- facts density, lists
  const paras = prose(body);
  const factual = paras.filter((p) => /\d|ГОСТ|GOST|EN \d|ISO|ASTM|ТР ТС|ТН ВЭД|HS|паспорт|ТТН|УПД|накладн|invoice|passport|certificate/i.test(p)).length;
  stats.factParas = `${factual}/${paras.length}`;
  if (paras.length && factual / paras.length < 0.5) W.push(`only ${factual} of ${paras.length} paragraphs carry a number, standard or document`);
  const listChars = body.split("\n").filter((l) => /^\s*([-*]|\d+\.)\s/.test(l)).join(" ").length;
  if (listChars / (body.length || 1) > 0.3) E.push(`lists are ${Math.round((listChars / body.length) * 100)}% of the text, max 30%`);

  // --- links
  const links = [...body.matchAll(/\]\((\/[^)]+)\)/g)].map((m) => m[1]);
  stats.links = links.length;
  if (links.length < 3 || links.length > 6) E.push(`${links.length} internal links, need 3–6`);
  if (!links.some((l) => l.startsWith("/catalog"))) E.push("no link to the catalog of the cluster");
  const blogLinks = links.filter((l) => l.startsWith("/blog/"));
  // A language with one article (Arabic now) has no neighbour to link to.
  if (!blogLinks.length && (!ctx.siblings || ctx.siblings.size > 1)) E.push("no link to a neighbouring article");
  if (blogLinks.length > 2) E.push(`${blogLinks.length} links to other articles, max 2`);
  if (ctx.siblings) for (const l of blogLinks) if (!ctx.siblings.has(l.slice(6))) E.push(`link to unknown article ${l}`);
  for (const m of body.matchAll(/\[([^\]]+)\]\(\//g)) if (/^(здесь|тут|подробнее|here|read more|click here)$/i.test(m[1].trim())) E.push(`generic anchor "${m[1]}"`);

  // --- geo: no city lists
  if (/(Москв\S*|Петербург\S*|Новосибирск\S*|Екатеринбург\S*|Казан\S*|Краснодар\S*)(,\s*\S+){3,}/.test(text)) W.push("looks like a list of cities");

  // --- sources
  if (!Array.isArray(a.sources) || a.sources.length < 2 || a.sources.some((s) => !s.title || !/^https?:\/\//.test(s.url))) E.push("sources: 2+ {title, url} with the documents the facts were checked against");

  return { errors: E, warnings: W, stats };
}

/** Result of the control agent's judgement pass, written by the agent per REVIEW-TASK.md. */
export function readReview(slug: string): Record<string, { verdict: string; notes?: string }> {
  const p = join(ROOT, slug, "review.json");
  if (!existsSync(p)) return {};
  try {
    return JSON.parse(readFileSync(p, "utf8")).langs ?? {};
  } catch {
    return {};
  }
}

if (process.argv[1]?.endsWith("blog-lint.ts")) {
  const only = process.argv.find((x) => x.startsWith("--only="))?.slice(7).split(",");
  const langArg = process.argv.find((x) => x.startsWith("--lang="))?.slice(7).split(",");
  const plan = readPlan();
  const siblingsIn = (lang: string) => new Set(plan.filter((t) => !t.drop && (lang === "ru" || !t.langs || t.langs.includes(lang))).map((t) => t.slug));
  let bad = 0, ok = 0;
  for (const t of plan) {
    if (only && !only.includes(t.slug)) continue;
    if (t.drop) continue;
    for (const lang of langArg ?? LANGS) {
      const a = readArticle(t.slug, lang as (typeof LANGS)[number]) as Ext | null;
      if (!a) continue;
      const r = lintArticle(a, lang, { query: lang === "ru" ? t.query : undefined, siblings: siblingsIn(lang) });
      if (r.errors.length) bad++; else ok++;
      if (only || r.errors.length) {
        console.log(`${t.slug}/${lang}: ${r.errors.length ? "FAIL" : "ok"}  ${JSON.stringify(r.stats)}`);
        for (const e of r.errors) console.log(`  ✗ ${e}`);
        if (only) for (const w of r.warnings) console.log(`  ! ${w}`);
      }
    }
  }
  console.log(`Lint: ${ok} pages pass, ${bad} fail`);
}
