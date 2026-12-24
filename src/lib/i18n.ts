import "server-only";

export const locales = ["en", "ru", "zh", "de", "es", "it", "fr", "tr", "ar", "pt"] as const;

/** Name of each language in that language, for the switcher. */
export const localeNames: Record<(typeof locales)[number], string> = {
  en: "English", ru: "Русский", zh: "中文", de: "Deutsch", es: "Español",
  it: "Italiano", fr: "Français", tr: "Türkçe", ar: "العربية", pt: "Português",
};

export const rtlLocales = new Set(["ar"]);
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

const dictionaries = {
  en: () => import("@/dictionaries/en.json").then((m) => m.default),
  ru: () => import("@/dictionaries/ru.json").then((m) => m.default),
  zh: () => import("@/dictionaries/zh.json").then((m) => m.default),
  de: () => import("@/dictionaries/de.json").then((m) => m.default),
  es: () => import("@/dictionaries/es.json").then((m) => m.default),
  it: () => import("@/dictionaries/it.json").then((m) => m.default),
  fr: () => import("@/dictionaries/fr.json").then((m) => m.default),
  tr: () => import("@/dictionaries/tr.json").then((m) => m.default),
  ar: () => import("@/dictionaries/ar.json").then((m) => m.default),
  pt: () => import("@/dictionaries/pt.json").then((m) => m.default),
};

export type Dictionary = Awaited<ReturnType<(typeof dictionaries)["en"]>>;

export const hasLocale = (value: string): value is Locale => (locales as readonly string[]).includes(value);

type Json = { [key: string]: unknown };

/** Missing keys fall back to English, so new screens work before every translation is in. */
function withFallback(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = base[k];
    out[k] = v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" ? withFallback(b as Json, v as Json) : v;
  }
  return out;
}

export async function getDictionary(locale: Locale): Promise<Dictionary> {
  const en = await dictionaries.en();
  if (locale === "en") return en;
  return withFallback(en, (await dictionaries[locale]()) as Json) as Dictionary;
}

/**
 * A localized JSON field ({ en, ru, … }) cut to the one language a page shows, for cached reads that are stored
 * with the page; t() reads the result the same way. Other values are returned as they are.
 */
export function oneLang<T>(value: T, locale: string): T {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const v = value as Record<string, unknown>;
  const keys = Object.keys(v);
  if (!keys.length || !keys.every((k) => (locales as readonly string[]).includes(k))) return value;
  return { [locale]: v[locale] ?? v[defaultLocale] ?? v[keys[0]] } as T;
}

/** Pick the text for a locale from a localized JSON field like { en, ru }. */
export function t(value: unknown, locale: Locale): string {
  if (value && typeof value === "object") {
    const v = value as Record<string, string>;
    return v[locale] ?? v[defaultLocale] ?? Object.values(v)[0] ?? "";
  }
  return typeof value === "string" ? value : "";
}

/** Search copy of a section page: its title, description, H1 and intro paragraph (dictionary "seo.<page>"). */
export type PageCopy = { title?: string; description?: string; h1?: string; intro?: string };

/**
 * The page copy a language wrote for itself, without the English fallback: these texts are written per market for
 * its search queries, so a language that has none of its own keeps its older heading and intro instead of English.
 */
export async function pageCopy(locale: Locale, page: string): Promise<PageCopy> {
  const own = (await dictionaries[locale]()) as unknown as { seo?: Record<string, PageCopy | undefined> };
  const v = own.seo?.[page];
  return v && typeof v === "object" ? v : {};
}
