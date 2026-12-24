/**
 * Second step after crawl.py: sorts the collected goods into the catalog's tree and writes prisma/data/producer-items.jsonl.gz.
 *   npx tsx scripts/producer-items/build.ts <dir with items-*.jsonl and lines-*.jsonl> [report.json]
 * Goods whose kind is not clear, news, vacancies, services, arms, alcohol, tobacco and medicines are left out.
 */
import { createHash } from "node:crypto";
import { fork } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { readGoodsTree } from "../../prisma/goods-tree";
import { itemKey, type ItemRow } from "../../prisma/producer-items";
import { COMMODITIES, FARM, FOOD, INDUSTRY } from "./commodities";
import { GAPS, GAPS_RETAIL } from "./gaps";
import { LEXICON } from "./lexicon";

type Raw = { name: string; lang: string | null; sku: string | null; brand: string | null; attrs: { key: string; value: string }[]; price: number | null; currency: string | null; unit: string | null; crumbs: string[]; url: string; at: string };
type Site = { slug: string; status: string; items: Raw[]; movedTo?: string };
type Producer = { slug: string; name: string; domain: string | null; industries: string[]; heavy?: boolean; about?: Record<string, string> | null; siteText?: string | null };
type Line = { t: string; url: string; k: "a" | "h1" | "h" | "li"; lang: string | null };
type Lines = { slug: string; title?: string; desc?: string; lines: Line[] };

const MAX_PER_COMPANY = 20;
/** So that one clothing shop does not fill a kind of goods with twenty shirts. */
const MAX_PER_KIND = 12;
/** Retail goods (clothes, phones, cosmetics …): the shops of those makers would fill the catalog, so few from each, and only with a price or characteristics. */
const RETAIL = ["Футболки и трикотаж", "Одежда мужская и женская", "Обувь повседневная и рабочая", "Сумки, ремни, чемоданы", "Постельное бельё и полотенца", "Телефоны, компьютеры и электроника", "Косметика и парфюмерия", "Игрушки и детские товары", "Спортивные товары", "Канцелярские товары", "Посуда и кухонные принадлежности", "Матрасы и спальные принадлежности", "Корма для домашних животных", "Ковры и покрытия текстильные", "Витамины"];
const RETAIL_PER_COMPANY = 3;
const MAX_OF_RETAIL_KIND = 30;
const decode = (s: string) => {
  let x = s;
  for (let i = 0; i < 2; i++) x = x.replace(/&amp;/g, "&").replace(/&#0?39;|&apos;|&#8217;/g, "’").replace(/&quot;|&#34;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
  return x.replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\ufeff\ufffd]/g, " ").replace(/\s+/g, " ").trim();
};

const { nodes } = readGoodsTree();
const byRu = new Map(nodes.filter((n) => n.name).map((n) => [n.name!.ru, n] as const));
const target = (ru: string) => { const n = byRu.get(ru); if (!n) throw new Error(`lexicon: "${ru}" is not in the tree`); return n.slug; };
const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/;
/** Alternatives of an expression, split at the top level. */
function splitTop(src: string) {
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const ch of src) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "|" && !depth) { parts.push(cur); cur = ""; } else cur += ch;
  }
  return [...parts, cur];
}
/** First two letters of the words an expression may begin with; null when that can't be told. Saves trying each of the ~500 expressions on every name. */
function starts(src: string): Set<string> | null {
  const out = new Set<string>();
  for (const alt of splitTop(src)) {
    if (CJK.test(alt)) { out.add("cjk"); continue; }
    const two = /^(\p{L})(\p{L})(?![?*{])/u.exec(alt);
    if (two) { out.add((two[1] + two[2]).toLowerCase()); continue; }
    if (!alt.startsWith("(") || alt.startsWith("(?")) return null;
    let depth = 0, end = 0;
    for (; end < alt.length; end++) { if (alt[end] === "(") depth++; if (alt[end] === ")" && !--depth) break; }
    const rest = alt.slice(end + 1);
    // Words inside the group shorter than two letters go on after it.
    const inner = starts(alt.slice(1, end));
    if (!inner) return null;
    inner.forEach((x) => out.add(x));
    if (/^[?*]/.test(rest)) { const next = starts(rest.slice(1).replace(/^ /, "")); if (!next) return null; next.forEach((x) => out.add(x)); }
  }
  return out;
}
const beginnings = (text: string) => { const b = new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => w.slice(0, 2))); if (CJK.test(text)) b.add("cjk"); return b; };
const mayFit = (s: Set<string> | null, b: Set<string>) => { if (!s) return true; for (const x of b) if (s.has(x)) return true; return false; };
/** "_" is the end of a word; Chinese and Japanese have no spaces, so their words match anywhere. */
function compile(src: string) {
  const src2 = splitTop(src).map((p) => p.replace(/_/g, "(?![\\p{L}\\p{N}])").replace(/\\w/g, "[\\p{L}\\p{N}]").replace(/\\S/g, "[\\p{L}\\p{N}-]"));
  const plain = src2.filter((p) => !CJK.test(p)), cjk = src2.filter((p) => CJK.test(p));
  return new RegExp([...(plain.length ? [`(?<![\\p{L}\\p{N}])(?:${plain.join("|")})`] : []), ...cjk].join("|"), "giu");
}
const RETAIL_SLUGS = new Set([...RETAIL, ...GAPS_RETAIL].map(target));
/** Words of gaps.ts are wider, so on a card they count only as its main word: the first one of "пледы шерстяные", the last one of "wool blankets". */
const GAP_RULES = GAPS.flatMap((g) => g.kinds.map(([ru, src]) => ({ for: g.for, slug: target(ru), re: compile(src), starts: starts(src) })));
const RULES = LEXICON.map(([ru, src]) => ({ slug: target(ru), re: compile(src), starts: starts(src) }));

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
  const b = beginnings(text);
  for (const r of RULES) if (mayFit(r.starts, b)) for (const m of text.matchAll(r.re)) {
    const at = first ? -m.index : m.index + m[0].length;
    if (!best || at > best.at || (at === best.at && m[0].length > best.len)) best = { slug: r.slug, at, len: m[0].length };
  }
  return best?.slug ?? null;
}
function byGaps(text: string, lang: string | null, industries: string[]): string | null {
  const head = text.split(CUT)[0].trim(), first = /[а-яё]/iu.test(text) || HEAD_FIRST.has(lang ?? "");
  const b = beginnings(head);
  for (const r of GAP_RULES) if (mayFit(r.starts, b) && (!r.for || r.for.some((i) => industries.includes(i)))) for (const m of head.matchAll(r.re)) if (first ? m.index === 0 : m.index + m[0].length >= head.length) return r.slug;
  return null;
}
/** A clothing or food maker does not sell rolled steel: such a match is a coincidence of words. */
const HEAVY = new Set(["metals", "ores", "energy", "recycling", "rubber", "chemicals"]);
const LIGHT_ONLY = (industries: string[]) => industries.length > 0 && industries.every((i) => ["textiles", "food", "beverages", "furniture", "agro"].includes(i));
/** Metals and ores come from metal companies; "forged" wheels of a car shop are car parts. */
const METAL_FIRM = ["steel", "nonferrous", "metalwork", "mining", "conglomerate", "trade", "building", "machinery", "manufacturing", "chemicals", "construction"];
const misfit = (cat: string, industries: string[]) => (LIGHT_ONLY(industries) && HEAVY.has(sectionOf.get(cat)!)) || (["metals", "ores"].includes(sectionOf.get(cat)!) && industries.length > 0 && !industries.some((i) => METAL_FIRM.includes(i)));
/** "Агрегат цементировочный" is no cement and "линия печенья" is no biscuit: machines do not go to the sections of materials and food. */
const MACHINE = compile("агрегат|станок|станк[аи]_|машин|аппарат|установк|оборудован|котел|котёл|камер[аы]_|лини[яи]_|дробилк|бетоноуклад|бетонн\\S* завод|бетоносмес|смесител|манипулятор|насос|транспортер|транспортёр|конвейер|дозатор|пресс_|печ[ьи]_|сепаратор|бункер|питател|фиксатор магнит|магнитн\\S* фиксатор|металлоформ|опалубк|форм\\S* для|ковш|цех_|виброплит|вибростол|шнек|тележк|погрузчик|резак|мельниц|фасовк|(machine|equipment|mixer|plant|crusher|line|pump|oven|cutter|grinder|press|machinery|conveyor)s?$");
const GOODS_NOT_MACHINES = new Set(["agro", "ingredients", "construction", "metals", "ores", "wood", "textiles", "chemicals", "energy", "leather", "recycling"]);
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

const NOT_GOODS = compile("vending machine in |when to change|the history of|gamme de|copper wire crusher|cable granulator|(properties|inspection|thickness|appearance)$|surface treatment for|manufacturer & supplier|срещу|революция|試作品|prototype|skins?_$|branchen|industrien_|projekty|success stor|academy|akademie|award|passport|certificat|zertifikat|datasheet|datenblatt|stellen|\\(m\\/w|dealer|händler|contact us|kontakt_|showroom|exhibition|messe_|trade fair|conference|report_|sustainab|nachhaltig|lease|leasing|finanz|insurance|price list|preisliste|click & collect|modelling_|virtual tour|recondition|refurbish|pre-owned|second hand|used_|restposten|necklace|earrings?_|bracelet|pendants?_|jewel|collier_|ohrring|armband_|halskette|brincos?_|colar_|pulseira|серьги|браслет|колье|alignment|scale model|entretien|changement|manufacturers?,? (factory|suppliers?)|expands_|improves_|introduc(es|ing)_|launch(es)?_|presents_|announc|l[öo]sung(en)?_|herstellung|produktionsverf|vermahlung|technolog(y|ies|ie|ien)_|verfahren_|sortiment|our products|applications?$|industries_|accessor(y|ies)$|zubehör$|versand|shipping (cost|protect|insur)|sample_|swatch|решени[ея]_|технологи|производство_|склад_|news_|blog|career|vacanc|job_|press release|faq|about us|our (story|team|history)|privacy|terms_|recipes?_|services?_|repair|rental|consult|training_|course|webinar|warranty|gift ?card|voucher|donat|membership|subscription|event_|project_|projects_|case stud|sdk_|software|download|catalog(ue)?s?_|productcatalog|brochure|how (to|do)|what is|why |best |top \\d|vs\\.?_|guide_|review_|новост|ваканс|услуг|ремонт|сервис|статьи|рецепт|отзыв|aktuelles|karriere|dienstleist|service_|katalog_|downloads?_|noticias|notícias|servicios|serviços|receitas?_|recetas?_|actualit|recette|services_|haber|hizmet|hoofdpagina|新闻|招聘|服务|供应商$|お知らせ|採用");
const REGULATED = compile("náboje|slot gacor|judi|casino|peptides?_|research use only|liquor|vodka|whisk|cognac|brandy|liqueur|wines?_|champagne|prosecco|beers?_|lager_|rum_|gin_|tequila|sake_|cider|водк|вино|пиво|коньяк|наливк|настойк|шампанск|wein_|weine_|sekt_|bier_|biere_|schnaps|likör|vino_|vinos_|cerveza|cerveja|vinho|cachaça|licor|vins?_|bière|birra|grappa|şarap|bira_|víno|pivo_|wódka|白酒|啤酒|葡萄酒|日本酒|焼酎|cigar|tobacco|vape|e-?liquid|nicotin|shisha|сигар|табак|кальян|tabak_|zigar|tabaco|烟草|电子烟|cbd_|hemp flower|cannabis|thc_|rifle|pistol|firearm|shotgun|ammunition|holster|suppressor|silencer|bayonet|knuckle|tactical knife|pepper spray|stun gun|взрывч|оруж|ружь|винтов(к|ок)|патрон\\S* (калибр|охот)|waffe|munition_|armas?_|sex toy|vibrator_ (rabbit|wand)|dildo|lingerie sexy|tablets? \\d+ ?mg|\\d+ ?mg_|antibiotic|injection_|таблетк|ампул|лекарств|medicament|arzneimittel|tabletten");
/** A shared expression with the "g" flag remembers its place, so it starts from zero each time. */
const hit = (re: RegExp, s: string) => { re.lastIndex = 0; return re.test(s); };
const SENTENCE = /[.!?]\s+\S+\s+\S+|\?$|^(\d+ (ways|tips|reasons))/iu;

const isGood = (i: Raw) => !hit(NOT_GOODS, i.name) && !hit(REGULATED, i.name) && !i.crumbs.some((c) => hit(REGULATED, c) || /^(news|blog|career|jobs|vacanc|faq|aktuelles|recipes|новости|вакансии|статьи)/i.test(c)) && !SENTENCE.test(i.name);

/** Lines of the makers' sites (lines.py): the whole line has to be the name of a commodity, and the company's industry has to fit. */
const MAX_LINES_PER_COMPANY = 16;
/** After the name a line may state the grade: "Отливки из чугуна СЧ20", "Пшеница 3 класс". */
const whole = (src: string) => new RegExp(`^(?:${compile(src).source})(?: (?:из|для|марк|гост|сорт|класс|ту|grade|[\\d№"«]).{0,45})?$`, "iu");
const compileKinds = (g: { for: string[] | null; kinds: [string, string][] }) => ({ for: g.for && new Set(g.for), kinds: g.kinds.map(([ru, src]) => ({ slug: target(ru), re: whole(src), starts: starts(src) })) });
const BARE = [...COMMODITIES, ...INDUSTRY, ...GAPS].map(compileKinds);
const FOOD_KINDS = compileKinds(FOOD);
const FARM_KINDS = compileKinds(FARM);
type Kinds = ReturnType<typeof compileKinds>;
const named = new Map<Kinds, Map<string, Kinds["kinds"]>>();
function kindsNamed(g: Kinds, bare: string) {
  const m = named.get(g) ?? new Map<string, Kinds["kinds"]>();
  named.set(g, m);
  const b = beginnings(bare);
  const got = m.get(bare) ?? g.kinds.filter((k) => mayFit(k.starts, b) && k.re.test(bare));
  m.set(bare, got);
  return got;
}
const FARM_ONLY_SEEDS = new Set(["Семена посевные", "Саженцы и посадочный материал", "Цветы срезанные, луковицы, зелень"].map(target));
/** Raw farm produce: "Apple Siri Remote" and "Honey Cornflakes" are not it, so a card has to be named just so or stand on a farm's site. */
const RAW_FARM = new Set(FARM_KINDS.kinds.map((k) => k.slug).filter((s) => !FARM_ONLY_SEEDS.has(s) && s !== target("Комбикорма и премиксы")));
const DISH = compile("salads?_|kits?_|dip_|dressing|flavou?r|cookies?|chips|crisps|soup|sauce|spread|bread|cream_|bars?_|cakes?_|tortilla|gravy|juice|ramen|noodle|pasta|cereal|granola|muesli|candied|candy|tablet|capsule|tonic|wrap|case_|cases_|skin|frame|liquid culture|консервант|цех|переработ|оборудован|suppe|brötchen|wurst|добавк|смеситель|соус|масло_|печень|варень|джем|сок_|напит|чипс|конфет|шоколад|торт|квашен|марин|солён|солен|мочён|мочен|сушен|сушён|субли|порош|заморож|betaalt|historien|gamme de|lecithin|лецитин|крахмал|starch");
const farmFits = (cat: string, name: string, inds: string[]) => {
  if (!RAW_FARM.has(cat)) return true;
  if (hit(DISH, name)) return false;
  if (inds.includes("agro")) return name.split(" ").length < 9;
  return inds.some((i) => ["food", "trade", "fishing"].includes(i)) && kindsNamed(FARM_KINDS, name.toLowerCase().replace(/\s*[([].*$/u, "").replace(/\s[-–|,].*$/u, "").trim()).length > 0;
};
const SEED_FIRM = compile("seeds?_|saat|zaden|semences|semillas|sementes|breed(er|ing)|семен|семян|селекц|tohum|nurser(y|ies)|питомник|саженц|flowers?_");
const NOT_FARM = compile("boerenbusiness|waltanna|ecorobot|elixir group|robot|drone|machinery|equipment|software|app_|irrigation|crop protection|agrochem|biostimul|fertili[sz]er|pesticid|laborator|research institute|аграрн\\S* универс|агрохим|удобрени|средств\\S* защиты|сельхозтехник|комбайн|трактор|оборудован");
/** Builders of plants, consultants and the like name the metals and minerals of their customers. */
const NOT_MAKER = compile("action network|stickers?|consult|engineering services|plant (builder|engineering)|equipment|technology provider|royalt|laborator|associations?_|institute|museum|recruit|testing_|software|консалтинг|институт|ассоциаци|союз_ производ");
const tidyLine = (t: string) => {
  let x = decode(t).replace(/\s*[:(]\s*(?:technical data|current|usd.*|история|properties)\)?$/iu, "").replace(/[®™©*›»«→>]+/gu, " ").replace(/^\s*(?:\d{1,2}[.)]|[-–•·])\s*/u, "").replace(/\s*(?:learn more|read more|more|подробнее|узнать больше|saiba mais|\(\d+\)|\d+ (?:products|товаров?|позици\S*))\s*$/iu, "").replace(/\s+/g, " ").trim();
  if (x.length > 4 && x === x.toUpperCase() && /\p{L}{4}/u.test(x)) x = x.toLowerCase();
  return x.charAt(0).toUpperCase() + x.slice(1);
};
function lineKind(name: string, tag: Line["k"], p: Producer, farm: "all" | "seeds" | "no", maker: boolean): string | null {
  // The phosphate and a map differ by letters' case only.
  if (name === "MAP") return p.industries.includes("fertilizers") ? target("Аммофос (MAP)") : null;
  const bare = name.toLowerCase().replace(/\s*\([^)]*\)\s*/g, " ").replace(/[,;:]\s.*$/u, "").trim();
  // "Нихромовый", "углеродных материалов", "Кремний (Si), %": a piece of a sentence or a row of a table of composition.
  if (/^[а-яё-]+(ый|ые|ая|ых|ыми|ами|ах)$/u.test(bare) || /^[а-яё-]+(ых|их|ыми|ого) /u.test(bare) || /%|\((si|mn|cr|ni|cu|mo|c|s|p)\)/i.test(name)) return null;
  if (!bare || bare.split(" ").length > 9 || /\d:\d\d:\d/.test(bare)) return null;
  const inds = p.industries;
  if (inds.includes("agro") && farm !== "no") for (const k of kindsNamed(FARM_KINDS, bare)) if (farm === "all" || FARM_ONLY_SEEDS.has(k.slug)) return k.slug;
  // A first cell of a table on a food maker's page is a row of the nutrition facts or an allergen.
  if (tag !== "li" && inds.some((i) => FOOD_KINDS.for!.has(i))) for (const k of kindsNamed(FOOD_KINDS, bare)) return k.slug;
  if (maker) for (const g of BARE) if (!g.for || inds.some((i) => g.for!.has(i))) for (const k of kindsNamed(g, bare)) return k.slug;
  return null;
}

/** Size and colour variants of one product ("Tee - Black / XL") share the name before the last " - ". */
const family = (n: string) => n.toLowerCase().replace(/\s[-–|/]\s[^-–|]{1,40}$/u, "").replace(/[\d.,]+\s*(ml|l|g|kg|gm|mm|cm|oz|мл|л|г|кг|мм)(?![\p{L}])/giu, "").replace(/\W+$/u, "").slice(0, 60);

type Stat = Record<"sites" | "collected" | "notGoods" | "noKind" | "variants" | "lines" | "kept" | "priced" | "companies", number>;
type Part = { stat: Stat; out: ItemRow[]; missed: string[] };

async function main() {
  const [dir, report] = process.argv.slice(2);
  const part = process.env.BUILD_PART;
  // Sorting is one long loop of regular expressions, so companies are split between the processor's cores.
  if (!part) {
    const n = Math.max(1, Math.min(availableParallelism(), 8));
    const tmp = mkdtempSync(join(tmpdir(), "items-"));
    const parts = await Promise.all(Array.from({ length: n }, (_, k) => new Promise<Part>((ok, fail) => fork(__filename, [dir, join(tmp, `${k}.json`)], { env: { ...process.env, BUILD_PART: `${k}/${n}` } }).on("exit", (code) => (code ? fail(new Error(`part ${k} failed`)) : ok(JSON.parse(readFileSync(join(tmp, `${k}.json`), "utf8"))))))));
    rmSync(tmp, { recursive: true });
    return finish(parts, report);
  }
  const [k, n] = part.split("/").map(Number);
  const mine = (slug: string) => createHash("md5").update(slug).digest()[0] % n === k;
  const producers = new Map(gunzipSync(readFileSync(join(__dirname, "../../prisma/data/producers.jsonl.gz"))).toString("utf8").split("\n").filter(Boolean).map((l) => { const p = JSON.parse(l) as Producer; return [p.slug, p] as const; }));
  const sites = readdirSync(dir).filter((f) => /^items-\d+\.jsonl$/.test(f)).flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).flatMap((l) => { try { const r = JSON.parse(l) as Site; return mine(r.slug) ? [r] : []; } catch { return []; } }));
  const linesOf = new Map(readdirSync(dir).filter((f) => /^lines-\d+\.jsonl$/.test(f)).flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).flatMap((l) => { try { const r = JSON.parse(l) as Lines; return r.lines.length && mine(r.slug) ? [[r.slug, r] as const] : []; } catch { return []; } })));
  const crawled = new Set(sites.map((s) => s.slug));
  for (const slug of linesOf.keys()) if (!crawled.has(slug)) sites.push({ slug, status: "lines", items: [] });
  const out: ItemRow[] = [];
  const at = statSync(dir).mtime.toISOString().slice(0, 10);
  const urls = new Set<string>();
  const stat: Stat = { sites: sites.length, collected: 0, notGoods: 0, noKind: 0, variants: 0, lines: 0, kept: 0, priced: 0, companies: 0 };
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
      const facts = i.price != null || i.attrs.length > 0;
      const own = kindOf(i.name, i.lang) ?? byGaps(i.name, i.lang, p.industries);
      const near = [...crumbs].reverse().slice(0, 2);
      const cat = own ?? near.map((c) => kindOf(c, i.lang)).find(Boolean) ?? (facts || i.sku ? near.map((c) => byGaps(c, i.lang, p.industries)).find(Boolean) : null) ?? null;
      // The section of the site alone is a weak hint for retail goods.
      if (cat && RETAIL_SLUGS.has(cat) && (!facts || !own)) { stat.notGoods++; continue; }
      if (!cat || (GOODS_NOT_MACHINES.has(sectionOf.get(cat)!) && hit(MACHINE, i.name.split(CUT)[0])) || misfit(cat, p.industries) || !farmFits(cat, i.name, p.industries)) { stat.noKind++; missed.push(`${p.industries.join(",")} | ${i.name} | ${crumbs.join(" > ")}`); continue; }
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
    let retail = 0;
    const score = (r: ItemRow) => (r.price != null ? 4 : 0) + Math.min(r.attrs!.length, 4);
    list.sort((a, b) => score(b) - score(a));
    const ranked = list.map((r) => { const k = kinds.get(r.cat) ?? 0; kinds.set(r.cat, k + 1); return { r, k }; }).filter(({ k }) => k < MAX_PER_KIND).filter(({ r }) => !RETAIL_SLUGS.has(r.cat) || retail++ < RETAIL_PER_COMPANY).sort((a, b) => a.k - b.k || score(b.r) - score(a.r)).slice(0, MAX_PER_COMPANY).map(({ r }, n) => ({ ...r, rank: n + (RETAIL_SLUGS.has(r.cat) ? 4 : 0) }));
    const ls = linesOf.get(s.slug);
    if (ls) {
      const who = [p.name, ls.title, ls.desc, p.siteText, p.about?.en, p.about?.ru].filter(Boolean).join(" ");
      const farm = p.industries.some((i) => ["fertilizers", "chemicals", "machinery"].includes(i)) || hit(NOT_FARM, who) ? "no" : hit(SEED_FIRM, who) ? "seeds" : "all";
      const maker = !hit(NOT_MAKER, [p.name, ls.title, p.about?.en].filter(Boolean).join(" "));
      const have = new Set(ranked.map((r) => r.cat));
      const best = new Map<string, { name: string; l: Line; w: number }>();
      for (const l of ls.lines) {
        const name = tidyLine(l.t);
        if (name.length < 2 || name.length > 70 || hit(REGULATED, name) || hit(NOT_GOODS, name)) continue;
        const cat = lineKind(name, l.k, p, farm, maker);
        if (!cat || have.has(cat)) continue;
        // A link to the goods' own page, then a heading; a plain name before a long one.
        const w = { a: 3, h1: 4, h: 2, li: 0 }[l.k] + Math.min(name.length, 30) / 30;
        const old = best.get(cat);
        if (!old || w > old.w) best.set(cat, { name, l, w });
      }
      [...best].sort((a, b) => b[1].w - a[1].w).slice(0, MAX_LINES_PER_COMPANY).forEach(([cat, { name, l }], n) => {
        stat.lines++;
        ranked.push({ producer: p.slug, cat, name, lang: l.lang && /^[a-z]{2}$/.test(l.lang) ? l.lang : null, brand: null, sku: null, attrs: [], price: null, currency: null, unit: null, url: `${l.url.split("#")[0]}#${cat}`, at, rank: ranked.length + (n > 3 ? 2 : 0) });
      });
    }
    out.push(...ranked);
    if (ranked.length) stat.companies++;
  }
  writeFileSync(report, JSON.stringify({ stat, out, missed } satisfies Part));
}

/** Goods that a person moved to another kind, left out or renamed after reading the list. */
function readCorrections() {
  const lines = readFileSync(join(__dirname, "corrections.tsv"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"));
  return new Map(lines.map((l) => {
    const [key, fix] = l.split("\t");
    if (fix !== "-" && !fix.startsWith("=") && !sectionOf.has(fix)) throw new Error(`corrections.tsv: "${fix}" is not in the tree`);
    return [key, fix] as const;
  }));
}

function finish(parts: Part[], report?: string) {
  const stat = parts.map((p) => p.stat).reduce((a, b) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v + b[k as keyof Stat]])) as Stat);
  const urls = new Set<string>();
  // Every brand of clothes has "Jackets" on its site; the catalog needs a sample of such kinds, the cards with facts first.
  const few = new Set(GAPS_RETAIL.map(target)), taken = new Map<string, number>();
  const weight = (r: ItemRow) => (r.price != null ? 0 : r.attrs?.length ? 1 : 2);
  const spare = new Set(parts.flatMap((p) => p.out).filter((r) => few.has(r.cat)).sort((a, b) => weight(a) - weight(b) || a.url.localeCompare(b.url)).filter((r) => { const n = taken.get(r.cat) ?? 0; taken.set(r.cat, n + 1); return n >= MAX_OF_RETAIL_KIND; }));
  const fixes = readCorrections();
  const out = parts.flatMap((p) => p.out).filter((r) => !spare.has(r) && !urls.has(r.url) && urls.add(r.url)).flatMap((r) => {
    const fix = fixes.get(itemKey(r.url));
    if (!fix) return [r];
    if (fix === "-") return [];
    return [fix.startsWith("=") ? { ...r, name: fix.slice(1) } : { ...r, cat: fix }];
  });
  stat.kept = out.length;
  stat.priced = out.filter((r) => r.price != null).length;
  const hash = new Map(out.map((r) => [r, createHash("sha256").update(r.url).digest("hex")] as const));
  out.sort((a, b) => a.producer.localeCompare(b.producer) || a.rank - b.rank || hash.get(a)!.localeCompare(hash.get(b)!));
  writeFileSync(join(__dirname, "../../prisma/data/producer-items.jsonl.gz"), gzipSync(out.map((r) => JSON.stringify(r)).join("\n") + "\n", { level: 9 }));
  console.log(stat);
  if (report) writeFileSync(report, JSON.stringify({ stat, missed: parts.flatMap((p) => p.missed) }, null, 1));
}
void main();
