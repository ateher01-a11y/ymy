/**
 * Second step after crawl.py: sorts the collected goods into the catalog's tree and writes prisma/data/producer-items.jsonl.gz.
 *   npx tsx scripts/producer-items/build.ts <dir with items-*.jsonl> [report.json]
 * Goods whose kind is not clear, news, vacancies, services, arms, alcohol, tobacco and medicines are left out.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { readGoodsTree } from "../../prisma/goods-tree";
import type { ItemRow } from "../../prisma/producer-items";
import { ALIASES, LEXICON } from "./lexicon";

type Raw = { name: string; lang: string | null; sku: string | null; brand: string | null; attrs: { key: string; value: string }[]; price: number | null; currency: string | null; unit: string | null; crumbs: string[]; url: string; at: string };
type Site = { slug: string; status: string; items: Raw[]; movedTo?: string };
type Producer = { slug: string; name: string; domain: string | null; industries: string[]; heavy?: boolean };

const MAX_PER_COMPANY = 20;
/** So that one clothing shop does not fill a kind of goods with twenty shirts. */
const MAX_PER_KIND = 8;
const decode = (s: string) => {
  let x = s;
  for (let i = 0; i < 2; i++) x = x.replace(/&amp;/g, "&").replace(/&#0?39;|&apos;|&#8217;/g, "’").replace(/&quot;|&#34;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
  return x.replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\ufeff\ufffd]/g, " ").replace(/\s+/g, " ").trim();
};

const { nodes } = readGoodsTree();
const byRu = new Map(nodes.filter((n) => n.name).map((n) => [n.name!.ru, n] as const));
const target = (ru: string) => { const n = byRu.get(ALIASES[ru] ?? ru); if (!n) throw new Error(`lexicon: "${ru}" is not in the tree`); return n.slug; };
const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/;
/** "_" is the end of a word; Chinese and Japanese have no spaces, so their words match anywhere. */
function compile(src: string) {
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const ch of src) {
    if (ch === "(" ) depth++;
    if (ch === ")") depth--;
    if (ch === "|" && !depth) { parts.push(cur); cur = ""; } else cur += ch;
  }
  parts.push(cur);
  const src2 = parts.map((p) => p.replace(/_/g, "(?![\\p{L}\\p{N}])").replace(/\\w/g, "[\\p{L}\\p{N}]").replace(/\\S/g, "[\\p{L}\\p{N}-]"));
  const plain = src2.filter((p) => !CJK.test(p)), cjk = src2.filter((p) => CJK.test(p));
  return new RegExp([...(plain.length ? [`(?<![\\p{L}\\p{N}])(?:${plain.join("|")})`] : []), ...cjk].join("|"), "giu");
}
const RULES = LEXICON.map(([ru, src]) => ({ slug: target(ru), re: compile(src) }));

// The tree's own names: a whole name of two words or more found in the product's name.
const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/\([^)]*\)/g, " ");
const words = (s: string) => norm(s).match(/[\p{L}\p{N}]+/gu) ?? [];
const stem = (w: string) => (w.length > 7 ? w.slice(0, -3) : w.length > 5 ? w.slice(0, -2) : w.length > 4 ? w.slice(0, -1) : w);
const NAMES = nodes.filter((n) => n.level === 2).flatMap((n) => Object.entries(n.name!).filter(([l]) => l !== "ar").flatMap(([l, v]) => {
  if (l === "zh") return [{ slug: n.slug, zh: v, stems: [] as string[] }];
  const st = words(v).filter((w) => !/^(и|для|из|and|for|of|und|für|aus|de|et|en|y|e|di|da|do|in|per|ve|a|la|le)$/.test(w)).map(stem);
  return st.length >= 2 && !/,|\//.test(v) ? [{ slug: n.slug, zh: "", stems: st }] : [];
})).sort((a, b) => b.stems.length - a.stems.length);

/** Languages where the main word comes first ("bomba de agua"); in the others it comes last ("water pump"). */
const HEAD_FIRST = new Set(["ru", "uk", "be", "kk", "es", "pt", "fr", "it", "ro", "ar", "vi", "id", "th"]);
const CUT = /\s[-–—|/]\s|[,(:;]|\s(?:for|with|w\/|für|mit|von|aus|from|by|in|para|com|con|pour|avec|per|с|со|для|из|от)\s/iu;

function byName(text: string): string | null {
  const st = new Set(words(text).map(stem));
  for (const n of NAMES) if (n.zh ? text.includes(n.zh) : n.stems.every((s) => st.has(s))) return n.slug;
  return null;
}
function byWords(text: string, first: boolean): string | null {
  let best: { slug: string; at: number; len: number } | null = null;
  for (const r of RULES) for (const m of text.matchAll(r.re)) {
    const at = first ? -m.index : m.index + m[0].length;
    if (!best || at > best.at || (at === best.at && m[0].length > best.len)) best = { slug: r.slug, at, len: m[0].length };
  }
  return best?.slug ?? null;
}
/** A clothing or food maker does not sell rolled steel: such a match is a coincidence of words. */
const HEAVY = new Set(["metals", "ores", "energy", "recycling", "rubber", "chemicals"]);
const LIGHT_ONLY = (industries: string[]) => industries.length > 0 && industries.every((i) => ["textiles", "food", "beverages", "furniture", "agro"].includes(i));
/** After "of", "with" or a comma a metal or a plastic is what the product is made of, not what it is. */
const offHeavy = (slug: string | null) => (slug && HEAVY.has(sectionOf.get(slug)!) ? null : slug);
const memo = new Map<string, string | null>();
function kindOf(text: string, lang: string | null): string | null {
  const first = /[а-яё]/iu.test(text) || HEAD_FIRST.has(lang ?? "");
  const key = `${first}|${text}`;
  if (memo.has(key)) return memo.get(key)!;
  const head = text.split(CUT)[0].trim();
  const found = byName(head) ?? byWords(head, first) ?? (head !== text ? offHeavy(byWords(text, true)) : null);
  memo.set(key, found);
  return found;
}
const sectionOf = new Map<string, string>();
for (const n of nodes) sectionOf.set(n.slug, n.parent ? (sectionOf.get(n.parent) ?? n.parent) : n.slug);

const NOT_GOODS = compile("skins?_$|modelling_|virtual tour|recondition|refurbish|pre-owned|second hand|used_|restposten|necklace|earrings?_|bracelet|pendants?_|jewel|collier_|ohrring|armband_|halskette|brincos?_|colar_|pulseira|серьги|браслет|колье|alignment|scale model|entretien|changement|manufacturers?,? (factory|suppliers?)|expands_|improves_|introduc(es|ing)_|launch(es)?_|presents_|announc|l[öo]sung(en)?_|herstellung|produktionsverf|vermahlung|technolog(y|ies|ie|ien)_|verfahren_|sortiment|our products|applications?$|industries_|accessor(y|ies)$|zubehör$|versand|shipping (cost|protect|insur)|sample_|swatch|решени[ея]_|технологи|производство_|склад_|news_|blog|career|vacanc|job_|press release|faq|about us|our (story|team|history)|privacy|terms_|recipes?_|services?_|repair|rental|consult|training_|course|webinar|warranty|gift ?card|voucher|donat|membership|subscription|event_|project_|projects_|case stud|sdk_|software|download|catalog(ue)?s?_|productcatalog|brochure|how (to|do)|what is|why |best |top \\d|vs\\.?_|guide_|review_|новост|ваканс|услуг|ремонт|сервис|статьи|рецепт|отзыв|aktuelles|karriere|dienstleist|service_|katalog_|downloads?_|noticias|notícias|servicios|serviços|receitas?_|recetas?_|actualit|recette|services_|haber|hizmet|hoofdpagina|新闻|招聘|服务|供应商$|お知らせ|採用");
const REGULATED = compile("alcohol|liquor|vodka|whisk|cognac|brandy|liqueur|wines?_|champagne|prosecco|beers?_|lager_|rum_|gin_|tequila|sake_|cider|водк|вино|пиво|коньяк|наливк|настойк|шампанск|wein_|weine_|sekt_|bier_|biere_|schnaps|likör|vino_|vinos_|cerveza|cerveja|vinho|cachaça|licor|vins?_|bière|birra|grappa|şarap|bira_|víno|pivo_|wódka|白酒|啤酒|葡萄酒|日本酒|焼酎|cigar|tobacco|vape|e-?liquid|nicotin|shisha|сигар|табак|кальян|tabak_|zigar|tabaco|烟草|电子烟|cbd_|hemp flower|cannabis|thc_|rifle|pistol|firearm|shotgun|ammunition|holster|suppressor|silencer|bayonet|knuckle|tactical knife|pepper spray|stun gun|взрывч|оруж|ружь|винтов(к|ок)|патрон\\S* (калибр|охот)|waffe|munition_|armas?_|sex toy|vibrator_ (rabbit|wand)|dildo|lingerie sexy|tablets? \\d+ ?mg|\\d+ ?mg_|antibiotic|injection_|таблетк|ампул|лекарств|medicament|arzneimittel|tabletten");
/** A shared expression with the "g" flag remembers its place, so it starts from zero each time. */
const hit = (re: RegExp, s: string) => { re.lastIndex = 0; return re.test(s); };
const SENTENCE = /[.!?]\s+\S+\s+\S+|\?$|^(\d+ (ways|tips|reasons))/iu;

const isGood = (i: Raw) => !hit(NOT_GOODS, i.name) && !hit(REGULATED, i.name) && !i.crumbs.some((c) => hit(REGULATED, c) || /^(news|blog|career|jobs|vacanc|faq|aktuelles|recipes|новости|вакансии|статьи)/i.test(c)) && !SENTENCE.test(i.name);

/** Size and colour variants of one product ("Tee - Black / XL") share the name before the last " - ". */
const family = (n: string) => n.toLowerCase().replace(/\s[-–|/]\s[^-–|]{1,40}$/u, "").replace(/[\d.,]+\s*(ml|l|g|kg|gm|mm|cm|oz|мл|л|г|кг|мм)(?![\p{L}])/giu, "").replace(/\W+$/u, "").slice(0, 60);

function main() {
  const [dir, report] = process.argv.slice(2);
  const producers = new Map(gunzipSync(readFileSync(join(__dirname, "../../prisma/data/producers.jsonl.gz"))).toString("utf8").split("\n").filter(Boolean).map((l) => { const p = JSON.parse(l) as Producer; return [p.slug, p] as const; }));
  const sites = readdirSync(dir).filter((f) => /^items-\d+\.jsonl$/.test(f)).flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as Site]; } catch { return []; } }));
  const out: ItemRow[] = [];
  const urls = new Set<string>();
  const stat = { sites: sites.length, collected: 0, notGoods: 0, noKind: 0, variants: 0, kept: 0, priced: 0, companies: 0 };
  const missed: string[] = [];
  for (const s of sites) {
    const p = producers.get(s.slug);
    if (!p) continue;
    const list: ItemRow[] = [];
    const seen = new Set<string>();
    for (const raw of s.items) {
      stat.collected++;
      const i = { ...raw, name: decode(raw.name), crumbs: raw.crumbs.map(decode).filter((c) => c && !/[{};]/.test(c)) };
      i.name = i.name.replace(/\s+[|–—-]\s+[^|–—-]*$/u, (tail) => (p.name && tail.toLowerCase().includes(p.name.toLowerCase().slice(0, 12)) ? "" : tail)).slice(0, 160).trim();
      // One word with neither price nor characteristics is a section of the site, not a product.
      const bare = i.price == null && !i.attrs.length && !i.sku && !/[\s\d]/.test(i.name) && !CJK.test(i.name);
      if (i.name.length < 3 || !/^https?:\/\//.test(i.url) || bare || !isGood(i)) { stat.notGoods++; continue; }
      const crumbs = i.crumbs.filter((c) => c.toLowerCase() !== i.name.toLowerCase());
      const cat = kindOf(i.name, i.lang) ?? [...crumbs].reverse().slice(0, 2).map((c) => kindOf(c, i.lang)).find(Boolean) ?? null;
      if (!cat || (LIGHT_ONLY(p.industries) && HEAVY.has(sectionOf.get(cat)!))) { stat.noKind++; missed.push(`${p.industries.join(",")} | ${i.name} | ${crumbs.join(" > ")}`); continue; }
      const fam = family(i.name);
      const url = i.url.split("#")[0];
      if (seen.has(fam) || urls.has(url)) { stat.variants++; continue; }
      seen.add(fam); urls.add(url);
      // Belarusian sites still write the old code of the rouble; a price of a few units is a placeholder of the shop's software.
      const currency = i.currency === "BYR" ? "BYN" : i.currency;
      const price = i.price != null && currency && i.price > 0.05 && !/^(9{4,}|1{4,}|123456?)(\.|$)/.test(String(i.price)) && i.price < 1e8 ? Math.round(i.price * 100) / 100 : null;
      list.push({
        producer: p.slug, cat, name: i.name, lang: i.lang && /^[a-z]{2}$/.test(i.lang) ? i.lang : null, brand: i.brand ? decode(i.brand) || null : null, sku: i.sku ? decode(i.sku) || null : null,
        attrs: i.attrs.map((a) => ({ key: decode(a.key), value: decode(a.value) })).filter((a) => a.key && a.value && !/[{}<>]/.test(a.key + a.value)).slice(0, 12), price, currency: price == null ? null : currency, unit: price == null ? null : i.unit, url, at: i.at, rank: 0,
      });
    }
    // The fullest cards first, one kind of goods after another.
    const kinds = new Map<string, number>();
    const score = (r: ItemRow) => (r.price != null ? 4 : 0) + Math.min(r.attrs!.length, 4);
    list.sort((a, b) => score(b) - score(a));
    const ranked = list.map((r) => { const k = kinds.get(r.cat) ?? 0; kinds.set(r.cat, k + 1); return { r, k }; }).filter(({ k }) => k < MAX_PER_KIND).sort((a, b) => a.k - b.k || score(b.r) - score(a.r)).slice(0, MAX_PER_COMPANY).map(({ r }, rank) => ({ ...r, rank }));
    out.push(...ranked);
    if (ranked.length) stat.companies++;
  }
  stat.kept = out.length;
  stat.priced = out.filter((r) => r.price != null).length;
  const key = (r: ItemRow) => createHash("sha256").update(r.url).digest("hex");
  out.sort((a, b) => a.producer.localeCompare(b.producer) || a.rank - b.rank || key(a).localeCompare(key(b)));
  writeFileSync(join(__dirname, "../../prisma/data/producer-items.jsonl.gz"), gzipSync(out.map((r) => JSON.stringify(r)).join("\n") + "\n", { level: 9 }));
  console.log(stat);
  if (report) writeFileSync(report, JSON.stringify({ stat, missed: missed.filter((_, i) => i % Math.ceil(missed.length / 400) === 0) }, null, 1));
}
main();
