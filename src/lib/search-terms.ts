/**
 * Catalog search terms: a query is split into words, every word must be found in the product name, its
 * characteristics or brand, and a word also matches its equivalents in other grading systems, so that
 * "фанера 2/3", "фанера II/III" and "фанера BB/CP" find the same sheets.
 * Groups are compared after normalize(): lower case, ё → е, the multiplication sign for x/х/*.
 */
const GROUPS: string[][] = [
  // Plywood grades: EN 635 ↔ ГОСТ 3916.1-2018 (B = I, BB = II, CP = III, C = IV).
  ["b/bb", "i/ii", "1/2"],
  ["bb/bb", "ii/ii", "2/2"],
  ["bb/cp", "ii/iii", "2/3"],
  ["cp/cp", "iii/iii", "3/3"],
  ["cp/c", "iii/iv", "3/4"],
  ["c/c", "iv/iv", "4/4"],
  ["ламинированная", "фоф", "film-faced"],
  // Cement: EN 197-1 ↔ ГОСТ 31108-2020.
  ["42,5r", "42.5r", "42,5б", "42.5б"],
  ["42,5n", "42.5n", "42,5н", "42.5н"],
  ["32,5r", "32.5r", "32,5б"],
  ["32,5n", "32.5n", "32,5н"],
  ["cem", "цем"],
  // Gypsum board: EN 520 ↔ ГОСТ 32614-2012.
  ["гклв", "влагостойкий", "moisture-resistant"],
  ["гкло", "огнестойкий", "fire-resistant"],
  // Rebar and steel.
  ["a500c", "а500с", "b500c", "в500с"],
  ["09г2с", "09g2s"],
  ["304", "08х18н10"],
  ["316l", "03х17н14м3"],
  ["430", "12х17"],
  // Road bitumen: penetration grade ↔ ГОСТ 33133-2014.
  ["60/70", "50/70"],
  ["80/100", "70/100"],
];

export function normalize(s: string): string {
  return s.toLowerCase().replace(/ё/g, "е").replace(/(\d)\s*[xх*]\s*(\d)/g, "$1×$2");
}

const INDEX = new Map<string, string[]>();
for (const g of GROUPS) for (const w of g) INDEX.set(normalize(w), g.map(normalize));

/** Words of a query, each with the alternatives that may stand for it. */
export function queryTerms(q: string): string[][] {
  return normalize(q)
    .split(/\s+/)
    .map((w) => w.replace(/^[«"'(]+|[»"'),.;:]+$/g, ""))
    .filter((w) => w.length > 0)
    .slice(0, 8)
    .map((w) => INDEX.get(w) ?? [w]);
}
