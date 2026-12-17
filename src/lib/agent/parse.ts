/**
 * A buyer's purchase request in plain words ("нужно 500 т арматуры в Казань до марта",
 * "need 2 000 pcs of steel pipes to Hamburg by May") turned into a search: product words,
 * quantity and unit, delivery city and a deadline. Rules only, no model: works without any key.
 * When an LLM is configured (lib/agent/llm) its reading is merged over this one.
 */
import { CITIES, type City } from "@/lib/geo";
import type { QtyUnit } from "@/lib/lot";

export type Parsed = {
  text: string;
  query: string; // product words left after quantity, city and dates are taken out
  words: string[]; // search stems
  qty: number | null;
  unit: QtyUnit | null;
  city: City | null;
  deadline: Date | null;
};

const UNIT_RX: [QtyUnit, string][] = [
  ["t", "тонн[аыу]?|тн|т\\.?|t|tons?|tonnes?|mt"],
  ["kg", "кг|килограмм(?:ов|а)?|kg|kilos?"],
  ["m3", "м3|м³|куб(?:ов|а|ометр(?:ов|а)?)?\\.?|m3|m³|cbm|cubic\\s+met(?:er|re)s?"],
  ["m2", "м2|м²|кв\\.?\\s*м|m2|m²|sq\\.?\\s*m"],
  ["pcs", "шт\\.?|штук[аи]?|pcs|pieces?|units?|ед\\.?"],
  ["set", "компл(?:ект(?:ов|а)?)?\\.?|sets?"],
  ["m", "пог\\.?\\s*м|метр(?:ов|а)?|м\\.?|m|met(?:er|re)s?"],
];
const MULT: Record<string, number> = { тыс: 1e3, "тыс.": 1e3, k: 1e3, thousand: 1e3, млн: 1e6, "млн.": 1e6, m: 1e6, million: 1e6 };

const MONTHS: [RegExp, number][] = [
  [/^(январ|jan)/, 0], [/^(феврал|feb)/, 1], [/^(март|mar)/, 2], [/^(апрел|apr)/, 3], [/^(ма[йяе]|may)/, 4], [/^(июн|jun)/, 5],
  [/^(июл|jul)/, 6], [/^(август|aug)/, 7], [/^(сентябр|sep)/, 8], [/^(октябр|oct)/, 9], [/^(ноябр|nov)/, 10], [/^(декабр|dec)/, 11],
];

const STOP = new Set([
  "нужно", "нужен", "нужна", "нужны", "надо", "требуется", "купить", "куплю", "закупить", "закупка", "ищу", "ищем", "хочу", "хотим", "прошу", "мне", "нам", "нас",
  "доставка", "доставкой", "доставить", "поставка", "поставить", "привезти", "срок", "сроком", "партия", "партию", "объем", "объём", "около", "примерно", "оптом", "опт",
  "в", "во", "до", "к", "ко", "на", "по", "с", "со", "из", "от", "для", "и", "или", "за", "через", "не", "позже", "чем", "года", "году", "г",
  "need", "needs", "want", "buy", "purchase", "looking", "for", "we", "i", "to", "in", "by", "of", "from", "the", "a", "an", "and", "or", "with", "delivery", "deliver", "delivered", "until", "before", "not", "later", "than", "about", "approx", "please",
]);

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е");

/** Stem of a word: common Russian case endings and English plurals cut, so "арматуры" finds "Арматура". */
export function stem(word: string): string {
  const w = norm(word);
  if (/[а-я]/.test(w)) {
    const cut = w.replace(/(ами|ями|ого|его|ому|ему|ыми|ими|иях|ией|ия|ов|ев|ей|ам|ям|ах|ях|ой|ый|ий|ая|яя|ое|ее|ые|ие|ую|юю|ом|ем|ы|и|а|я|о|е|у|ю|ь)$/, "");
    return cut.length >= 3 ? cut : w;
  }
  if (w.length > 4 && w.endsWith("es") && /(ss|sh|ch|x)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/** Word stems of a city name, for matching declined forms: "Казань" ~ "Казани", "Нижний Новгород" ~ "Нижнем Новгороде". */
function cityStems(name: string) {
  return norm(name).split(/[\s-]+/).map((w) => (w.length > 5 ? w.slice(0, w.length - 2) : w.length > 3 ? w.slice(0, w.length - 1) : w));
}

function findCity(tokens: string[]): { city: City; at: number; len: number } | null {
  let best: { city: City; at: number; len: number; score: number } | null = null;
  for (const c of CITIES) {
    for (const name of [c.ru, c.en, c.id]) {
      const st = cityStems(name);
      for (let i = 0; i + st.length <= tokens.length; i++) {
        const ok = st.every((s, j) => tokens[i + j].startsWith(s) && tokens[i + j].length <= s.length + 4);
        const score = st.join("").length;
        if (ok && (!best || score > best.score)) best = { city: c, at: i, len: st.length, score };
      }
    }
  }
  return best;
}

function monthDate(m: number, day: number | null, year: number | null, now: Date) {
  let y = year ?? now.getFullYear();
  if (year == null && (m < now.getMonth() || (m === now.getMonth() && day != null && day < now.getDate()))) y += 1;
  return new Date(Date.UTC(y, m, day ?? 1));
}

/** Deadline from "до марта", "к 15.03", "by May 2027", "через 2 месяца", "in 3 weeks". Returns the date and the words it used. */
function findDeadline(text: string, now: Date): { date: Date; span: string } | null {
  const t = norm(text);
  let m = t.match(/(?:до|к|by|before|until)\s+(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/);
  if (m) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null;
    return { date: monthDate(Number(m[2]) - 1, Number(m[1]), y, now), span: m[0] };
  }
  m = t.match(/(?:через|in|within|за)\s+(\d+)\s*(дн(?:я|ей)?|день|days?|недел[ьюи]|weeks?|месяц(?:а|ев)?|months?)/);
  if (m) {
    const n = Number(m[1]);
    const days = /нед|week/.test(m[2]) ? 7 : /мес|month/.test(m[2]) ? 30 : 1;
    return { date: new Date(now.getTime() + n * days * 86_400_000), span: m[0] };
  }
  m = t.match(/(?:до|к|by|before|until|в|in)\s+(?:(\d{1,2})\s+)?([a-zа-я]+)(?:\s+(\d{4}))?/g)?.map((s) => s.match(/(?:до|к|by|before|until|в|in)\s+(?:(\d{1,2})\s+)?([a-zа-я]+)(?:\s+(\d{4}))?/)!).find((x) => MONTHS.some(([rx]) => rx.test(x[2]) && x[2].length >= 3)) ?? null;
  if (m) {
    const month = MONTHS.find(([rx]) => rx.test(m![2]))![1];
    const inMonth = /^(в|in)\s/.test(m[0]); // "в марте" = by the end of March
    const d = monthDate(month, m[1] ? Number(m[1]) : null, m[3] ? Number(m[3]) : null, now);
    return { date: inMonth && !m[1] ? new Date(Date.UTC(d.getUTCFullYear(), month + 1, 0)) : d, span: m[0] };
  }
  return null;
}

export function parseRequest(text: string, now = new Date()): Parsed {
  let rest = ` ${norm(text).replace(/[«»"“”(),;:!?]/g, " ")} `;
  let qty: number | null = null;
  let unit: QtyUnit | null = null;

  for (const [u, rx] of UNIT_RX) {
    const re = new RegExp(`(\\d[\\d\\s]*(?:[.,]\\d+)?)\\s*(тыс\\.?|млн\\.?|k|thousand|million)?\\s*(?:${rx})(?=[\\s.,]|$)`, "i");
    const m = rest.match(re);
    if (m) {
      qty = Number(m[1].replace(/\s/g, "").replace(",", ".")) * (m[2] ? MULT[m[2].toLowerCase()] ?? 1 : 1);
      unit = u;
      rest = rest.replace(m[0], " ");
      break;
    }
  }
  if (qty == null) {
    const m = rest.match(/(\d[\d\s]*(?:[.,]\d+)?)\s*(тыс\.?|млн\.?|thousand|million)?(?=\s)/);
    if (m && !/\d{1,2}[./]\d/.test(m[0])) {
      qty = Number(m[1].replace(/\s/g, "").replace(",", ".")) * (m[2] ? MULT[m[2].toLowerCase()] ?? 1 : 1);
      rest = rest.replace(m[0], " ");
    }
  }

  const dl = findDeadline(rest, now);
  if (dl) rest = rest.replace(dl.span, " ");

  const tokens = rest.split(/\s+/).filter(Boolean);
  const hit = findCity(tokens);
  if (hit) tokens.splice(hit.at, hit.len);

  const words = tokens.filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
  return {
    text,
    query: words.join(" "),
    words: [...new Set(words.map(stem))],
    qty: qty && qty > 0 && qty < 1e10 ? qty : null,
    unit,
    city: hit?.city ?? null,
    deadline: dl?.date ?? null,
  };
}
