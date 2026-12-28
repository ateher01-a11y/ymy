import "server-only";
/**
 * What a search request means: each word becomes its forms, the same word in other languages, the correct
 * spelling, and the parts of the catalog it names. Both lists of the catalog (sellers' offers and goods from
 * producers' sites) are searched with one plan:
 *   exact   — every word is found in the goods or names their part of the catalog;
 *   similar — nothing fits all of it: goods with most of the words, then the neighbours in the catalog.
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { goodsTree, type GoodsCategory, type GoodsTree } from "@/lib/goods";
import { normalize, queryTerms } from "@/lib/search-terms";
import { closest, concepts, conceptsOf, isCjk, meaningful, otherLayout, splitWords, stem, toCyrillic, alphabet } from "@/lib/search-words";

export type SearchWord = {
  /** Words of the goods' text that stand for the asked one. */
  forms: string[];
  /** Pieces of text searched as they are: grades, sizes, article numbers, Chinese and Japanese. */
  pieces: string[];
  /** Goods called by this word, and goods whose name only mentions it. */
  strong: string[]; weak: string[];
};
export type SearchPlan = {
  words: SearchWord[];
  /** The request as it was understood, when a word was misspelt. */
  fixed: string | null;
  /** The asked words, for goods named exactly so. */
  phrase: string;
  /** Parts of the catalog the request names, closest first. */
  categories: GoodsCategory[];
  /** Those of them the request fits best. */
  meant: string[];
  /** Goods next to the named ones in the catalog, for when those have no offers: the same group, the section, then what they are made of and made into. */
  near: string[][];
  /** Numbers of the asked grades and sizes: "42,5" of "42,5н". */
  numbers: string[];
  /** The request names a whole part of the catalog, so the list shows its kinds in turn. */
  broad: boolean;
};

/** Words of the goods' names with the number of goods, for forms and spelling. */
async function nameWords(): Promise<[string, number][]> {
  const rows = await db.$queryRaw<{ word: string; n: number }[]>`
    SELECT word, sum(n)::int AS n FROM (
      SELECT word, ndoc AS n FROM ts_stat('SELECT words FROM "ProducerItem" WHERE NOT hidden', 'a')
      UNION ALL SELECT word, ndoc FROM ts_stat('SELECT to_tsvector(''simple'', translate(lower(name::text), ''ё'', ''е'')) FROM "Product" WHERE published')
    ) w WHERE length(word) BETWEEN 2 AND 40 AND word ~ '[^0-9.,-]' GROUP BY word`;
  return rows.map((r) => [r.word, r.n]);
}

type CatName = { c: GoodsCategory; leaf: boolean; head: Set<string>; all: Set<string>; text: string };
type Lexicon = { tree: GoodsTree; cats: CatName[]; known: Map<string, number>; byStem: Map<string, string[]>; names: string[] };
function namesOf(tree: GoodsTree): CatName[] {
  return tree.all.map((c) => {
    const head = new Set<string>();
    const all = new Set<string>();
    const names = Object.entries((c.name ?? {}) as Record<string, string>);
    for (const [lang, name] of names) {
      // "Медь, латунь, бронза" names three goods, "Лом медный" one: the word in front of each part is what it is called by
      // (the last one where the main word closes the name: "copper wire").
      for (const part of normalize(name).split(/[,:/()]| и | and | und | et | y | e | ve /)) {
        const words = splitWords(part).map(stem);
        if (!words.length) continue;
        words.forEach((w) => all.add(w));
        head.add(["en", "de", "tr"].includes(lang) ? words.at(-1)! : words[0]);
      }
    }
    return { c, leaf: !tree.children.get(c.id)?.length, head, all, text: names.map(([, n]) => normalize(n)).join(" ") };
  });
}

/** Weight of the words of the catalog's own names among the known words. */
const OWN_WORD = 3000;
let ready: Promise<Lexicon> | undefined;
const KEEP = 15 * 60_000;
/** Kept in the server's memory: building it takes a few hundred milliseconds. A timer drops it, so new goods' words come in. */
function lexicon(): Promise<Lexicon> {
  if (!ready) {
    ready = build();
    ready.catch(() => (ready = undefined));
    setTimeout(() => (ready = undefined), KEEP).unref?.();
  }
  return ready;
}
/** The next search reads the words anew. */
export function resetSearchWords() {
  ready = undefined;
}

async function build(): Promise<Lexicon> {
  const [tree, source] = await Promise.all([goodsTree(), nameWords()]);
  const cats = namesOf(tree);
  const known = new Map(source);
  const byStem = new Map<string, string[]>();
  for (const [w] of source) { const s = stem(w); const l = byStem.get(s); if (l) l.push(w); else byStem.set(s, [w]); }
  const names = [...known.keys()];
  // Corrections prefer the words of the catalog's own names and of the lists of meanings.
  for (const c of cats) for (const w of splitWords(c.text)) if (w.length > 2) known.set(w, Math.max(known.get(w) ?? 0, OWN_WORD));
  for (const c of concepts) for (const w of c.words) known.set(w, Math.max(known.get(w) ?? 0, OWN_WORD * 2));
  return { tree, cats, known, byStem, names };
}

const below = (tree: GoodsTree, c: GoodsCategory): GoodsCategory[] => [c, ...(tree.children.get(c.id) ?? []).flatMap((x) => below(tree, x))];

type Named = { strong: Set<string>; weak: Set<string>; direct: Map<string, number> };
/** Parts of the catalog called by a word. */
function named(tree: GoodsTree, cats: CatName[], word: string): Named {
  const strong = new Set<string>();
  const weak = new Set<string>();
  const direct = new Map<string, number>();
  const found = conceptsOf(word);
  const stems = new Set([stem(word), ...found.flatMap((c) => [...c.stems])]);
  const cjk = found.flatMap((c) => c.words).concat(word).filter(isCjk);
  const has = (n: CatName) => [...stems].some((s) => n.all.has(s)) || cjk.some((w) => n.text.includes(w));
  const own = stem(word);
  // Names in the asked word's own alphabet decide; a translation is taken only without them, because it may mean
  // something else too: "сляб" is steel, "slab" is also granite.
  const local = [...stems].filter((s) => alphabet(s) === alphabet(word));
  let hits = cats.filter((n) => local.some((s) => n.all.has(s)));
  if (hits.length) for (const s of stems) { if (!local.includes(s)) stems.delete(s); }
  else hits = cats.filter(has);
  // The beginning of a word, while no name has the word itself: "подшип".
  if (!hits.length && !found.length && own.length >= 4 && !isCjk(word)) hits = cats.filter((n) => [...n.all].some((s) => s.startsWith(own) || s.startsWith(word)));
  const hitIds = new Set(hits.map((h) => h.c.id));
  for (const h of hits) {
    const head = [...stems].some((s) => h.head.has(s)) || cjk.length > 0;
    const inside = below(tree, h.c);
    // A name that lists several goods stands for all of them only if none of the goods inside has the word itself.
    const covers = h.leaf || !inside.slice(1).some((x) => hitIds.has(x.id));
    for (const x of covers ? inside : [h.c]) (head ? strong : weak).add(x.id);
    if (covers) direct.set(h.c.id, (head ? 2 : 1) + (h.all.has(own) ? 1 : 0));
  }
  for (const slug of found.flatMap((c) => c.slugs)) {
    const c = tree.bySlug.get(slug);
    if (!c) continue;
    for (const x of below(tree, c)) strong.add(x.id);
    direct.set(c.id, 5);
  }
  return { strong, weak, direct };
}

function formsOf(lex: Lexicon, word: string): string[] {
  const own = stem(word);
  const out = new Set(lex.byStem.get(own) ?? []);
  // Longer words made of this one: "насосный", "металлочерепица", "edelstahl".
  if (word.length >= 5 && own.length >= 4 && !own.startsWith("=")) for (const w of lex.names) if (w.startsWith(own) || (own.length >= 5 && w.endsWith(word))) out.add(w);
  for (const c of conceptsOf(word)) for (const s of c.stems) for (const w of lex.byStem.get(s) ?? []) out.add(w);
  return [...out];
}

/** Whether goods, characteristics or companies have the word although no name does. */
async function mentioned(word: string): Promise<boolean> {
  const like = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db.$queryRaw<{ ok: boolean }[]>`SELECT EXISTS (SELECT 1 FROM "ProducerItem" WHERE words @@ ${tsquery([word])}::tsquery)
    OR EXISTS (SELECT 1 FROM "Product" WHERE published AND lower(coalesce(brand, '') || ' ' || coalesce(sku, '')) LIKE ${like})
    OR (${word.length} > 3 AND EXISTS (SELECT 1 FROM "Producer" p WHERE NOT p.hidden AND lower(p.name) LIKE ${like} AND EXISTS (SELECT 1 FROM "ProducerItem" i WHERE i."producerId" = p.id))) AS ok`;
  return rows[0].ok;
}

const tsquery = (words: string[]) => words.map((w) => `'${w.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`).join(" | ");

export async function searchPlan(q: string): Promise<SearchPlan | null> {
  const text = normalize(q.slice(0, 200)).trim();
  if (!text) return null;
  const lex = await lexicon();
  const { tree } = lex;
  // Grades and sizes ("ii/iii", "42,5н", "40×20", article numbers) are searched as written, words by their forms.
  const parts = meaningful(queryTerms(text).flatMap((alts) => (alts.length > 1 || /\d/.test(alts[0]) || isCjk(alts[0]) ? [alts[0]] : splitWords(alts[0]))));
  const words: SearchWord[] = [];
  const found: Named[] = [];
  const read: string[] = [];
  let shown = text;
  for (let w of parts) {
    const alts = queryTerms(w)[0] ?? [w];
    if (/\d/.test(w) || (alts.length > 1 && !/^[\p{L}-]+$/u.test(w))) {
      words.push({ forms: [], pieces: alts, strong: [], weak: [] });
      read.push(w);
      continue;
    }
    let where = named(tree, lex.cats, w);
    let forms = formsOf(lex, w);
    // A word nobody uses in this form is a mistake if a catalog word is one letter away, even when some longer word begins like it.
    const exists = lex.known.has(w) || lex.byStem.has(stem(w)) || conceptsOf(w).length > 0;
    if (!exists && !isCjk(w)) {
      const guess = closest(w, lex.known);
      const useless = !where.direct.size && !forms.length;
      let right = guess && guess.distance <= 1 && stem(guess.word) !== stem(w) && (lex.known.get(guess.word) ?? 0) >= OWN_WORD ? guess.word : null;
      if (useless && !(await mentioned(w))) {
        const raw = text.split(/\s+/).find((x) => splitWords(x).includes(w)) ?? w;
        const typed = [otherLayout(raw), ...(/^[a-z']+$/.test(w) ? [toCyrillic(w)] : [])].flatMap((x) => { const l = splitWords(x); return l.length === 1 && l[0].length > 2 ? l : []; });
        right = typed.find((x) => named(tree, lex.cats, x).direct.size || formsOf(lex, x).length) ?? right ?? (where.direct.size ? null : guess?.word)
          ?? typed.map((x) => closest(x, lex.known, 1)?.word).find((x) => x) ?? null;
      }
      if (right) {
        const raw = text.split(/\s+/).find((x) => splitWords(x).includes(w));
        shown = shown.replace(raw && right !== guess?.word ? raw : w, right);
        w = right;
        where = named(tree, lex.cats, w);
        forms = formsOf(lex, w);
      }
    }
    for (const a of alts) if (a !== w) forms.push(...splitWords(a));
    words.push({ forms: [...new Set([w, ...forms])].slice(0, 600), pieces: isCjk(w) ? [w, ...conceptsOf(w).flatMap((c) => c.words.filter(isCjk))] : [], strong: [...where.strong], weak: [...where.weak].filter((id) => !where.strong.has(id)) });
    found.push(where);
    read.push(w);
  }
  if (!words.length) return null;

  // Parts of the catalog that fit every word come first, then those that fit some.
  const score = new Map<string, number>();
  for (const f of found) for (const [id, s] of f.direct) {
    const all = found.every((g) => g.strong.has(id) || g.weak.has(id));
    score.set(id, Math.max(score.get(id) ?? 0, s + (all && found.length > 1 ? 10 : 0)));
  }
  const top = Math.max(0, ...score.values());
  const categories = [...score].filter(([, s]) => (top >= 10 ? s >= 10 : true)).sort((a, b) => b[1] - a[1]).map(([id]) => tree.byId.get(id)!);
  const near: string[][] = [[], []];
  for (const c of categories.slice(0, 12)) {
    const path = tree.path(c.slug);
    [path[1] ?? path[0], path[0]].forEach((p, i) => near[i].push(...below(tree, p).map((x) => x.id)));
  }
  // Then what the named goods, or their group, are made of and made into: scrap leads to metal.
  for (const list of [categories.slice(0, 12), near[0].map((id) => tree.byId.get(id)!)]) near.push(list.flatMap((c) => below(tree, c)).flatMap((c) => [...tree.usedFor(c), ...tree.madeFrom(c)]).map((c) => c.id));
  return {
    words, categories, meant: [...score].filter(([, x]) => x === top).map(([id]) => id), phrase: read.join(" "), fixed: shown === text ? null : shown, near: near.map((l) => [...new Set(l)]),
    numbers: words.flatMap((w) => w.pieces.flatMap((p) => p.match(/\d[\d.,/×-]*\d/g) ?? [])).filter((n) => n.length > 2),
    broad: words.length === 1 && categories.slice(0, 1).some((c) => tree.children.get(c.id)?.length),
  };
}

/** The columns a plan looks at: the words (names marked A), the plain text, the name, the category and the company. */
export type SearchColumns = { words: Prisma.Sql; text: Prisma.Sql; name: Prisma.Sql; category: Prisma.Sql; company: Prisma.Sql };

const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

/** SQL of a plan: `fits` and `score` for goods that match every word, `some` and `someScore` for those that match a part. */
export function planSql(plan: SearchPlan, c: SearchColumns) {
  const single = plan.words.length === 1;
  const each = plan.words.map((w) => {
    const inKind = [...w.strong, ...w.weak];
    const names = w.forms.filter((f) => f.length < 60);
    const inName = names.length ? Prisma.sql`${c.words} @@ ${names.map((f) => `'${f.replace(/\\/g, "\\\\").replace(/'/g, "''")}':A`).join(" | ")}::tsquery` : Prisma.sql`false`;
    // A word that names a kind of goods is not looked for in the characteristics when it stands alone: "медь" is not every device with a copper wire.
    const wide = !(single && inKind.length);
    const inText = wide && names.length ? Prisma.sql`${c.words} @@ ${tsquery(names)}::tsquery` : Prisma.sql`false`;
    const piece = w.pieces.length ? Prisma.sql`(${Prisma.join(w.pieces.map((p) => Prisma.sql`${c.text} LIKE ${like(p)}`), " OR ")})` : Prisma.sql`false`;
    const maker = wide && (names[0]?.length ?? 0) > 2 ? Prisma.sql`${c.company} LIKE ${like(names[0])}` : Prisma.sql`false`;
    const strong = Prisma.sql`${c.category} = ANY(${w.strong})`;
    const weak = Prisma.sql`${c.category} = ANY(${w.weak})`;
    return {
      ok: Prisma.sql`(${strong} OR ${weak} OR ${inName} OR ${inText} OR ${piece} OR ${maker})`,
      score: Prisma.sql`(CASE WHEN ${strong} THEN 4 WHEN ${weak} THEN 1 ELSE 0 END + CASE WHEN ${inName} THEN 3 WHEN ${piece} THEN 3 WHEN ${inText} THEN 1 ELSE 0 END)`,
    };
  });
  const phrase = Prisma.sql`(CASE WHEN ${c.name} LIKE ${like(plan.phrase)} THEN 2 ELSE 0 END)`;
  const score = Prisma.sql`(${Prisma.join(each.map((e) => e.score), " + ")} + ${phrase})`;
  const count = Prisma.sql`(${Prisma.join(each.map((e) => Prisma.sql`${e.ok}::int`), " + ")})`;
  return {
    fits: Prisma.sql`(${Prisma.join(each.map((e) => e.ok), " AND ")})`,
    some: Prisma.sql`(${Prisma.join(each.map((e) => e.ok), " OR ")})`,
    score, someScore: Prisma.sql`(${count} * 100 + ${score})`,
    named: Prisma.sql`(${c.category} = ANY(${plan.words.flatMap((w) => w.strong)}))`,
  };
}

/** Sections, groups and goods for the chips above the results; a named part of the catalog shows what is inside it. */
export function planCategories(tree: GoodsTree, plan: SearchPlan, take = 24): GoodsCategory[] {
  const out: GoodsCategory[] = [];
  // Only the parts meant by the word open: "металл" lists the groups of metals, not every ore of the ores named by metal.
  const open = new Set(plan.broad ? plan.meant : []);
  for (const c of plan.categories) {
    out.push(c);
    if (open.has(c.id)) out.push(...(tree.children.get(c.id) ?? []));
  }
  return [...new Map(out.map((c) => [c.id, c])).values()].slice(0, take);
}
