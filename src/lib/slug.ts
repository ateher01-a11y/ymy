/**
 * Human-readable product URLs (ЧПУ): the Russian name transliterated for Yandex and Google, with sizes kept readable:
 * "Фанера берёзовая 2500×1250 12 мм, сорт II/III (BB/CP)" → "fanera-berezovaya-2500x1250-12mm-2-3-bb-cp".
 * A short tail (the demo "pl432" or a random hex) keeps slugs unique when two sellers list the same name.
 */
import { randomBytes } from "node:crypto";

// Transliteration as Yandex does it in its own URLs (close to GOST 7.79 system B without diacritics).
const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};
const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", e: "e" };
// Units written right after a number lose the space: "12 мм" → "12mm", "20 т" stays "20t".
const UNIT = "мм|см|м|км|кг|т|г|л|мл|mm|cm|m|kg|t|g|l|ml";
const MAX = 80;

export function slugBase(name: string) {
  let s = name.toLowerCase().normalize("NFC");
  // Plywood and similar grades: "сорт II/III" → "2-3" (Russian buyers search both ways, digits read better in a URL).
  s = s.replace(/(?:сорт|sort|grade)\s+([iv]+|e)\s*\/\s*([iv]+|e)(?![a-zа-я])/g, (_, a: string, b: string) => `${ROMAN[a] ?? a}-${ROMAN[b] ?? b}`);
  // Sizes: 2500×1250, 2500x1250, 2500*1250, 2500х1250 (Cyrillic х) → 2500x1250.
  s = s.replace(/(\d)\s*[×xх*]\s*(?=\d)/g, "$1x");
  // Decimals: 12,5 / 12.5 → 12-5.
  s = s.replace(/(\d)[.,](?=\d)/g, "$1-");
  s = s.replace(new RegExp(`(\\d)\\s+(${UNIT})(?![a-zа-я0-9])`, "g"), "$1$2");
  s = s.replace(/%/g, "-pct").replace(/№/g, "-n");
  s = s.replace(/[а-яё]/g, (ch) => CYR[ch] ?? "").normalize("NFKD");
  // "x" between digits stays; every other non-alphanumeric run becomes one hyphen.
  s = s.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (s.length > MAX) s = s.slice(0, MAX).replace(/-[^-]*$/, "");
  return s;
}

/** Slug for a product: the Russian name when there is one (Russia is the main market), else English, else any. */
export function productSlug(name: unknown, tail?: string) {
  const n = (name ?? {}) as Record<string, string>;
  const text = typeof name === "string" ? name : n.ru || n.en || Object.values(n).find(Boolean) || "";
  const base = slugBase(text) || "product";
  const end = tail || randomBytes(3).toString("hex");
  // "armatura-b500c" already ends with its tail "b500c": no need to repeat it.
  return base === end || base.endsWith(`-${end}`) ? base : `${base}-${end}`;
}

/** The last part of an existing slug ("pl432", "3fa9c1"): kept when the slug is rebuilt, so it stays unique. */
export function slugTail(slug: string) {
  const m = /-([a-z0-9]*\d[a-z0-9]*)$/.exec(slug);
  if (!m || m[1].length < 3 || m[1].length > 8) return undefined;
  return m ? m[1] : undefined;
}

/** Slug for a company or tender: readable name plus a short tail (end of its id, or random for a new one), so it stays unique. */
export function entitySlug(text: string, tail = randomBytes(3).toString("hex")) {
  return `${slugBase(text) || "item"}-${tail}`;
}

/** A database id (cuid) rather than a slug: old links to /companies/{id} and /rfq/{id}. */
export const isCuid = (s: string) => /^c[a-z0-9]{24}$/.test(s);

/** Path key of a company or tender in links: its readable slug, or the id until the slug is filled in. */
export const urlKey = (x: { id: string; slug: string | null }) => x.slug ?? x.id;
