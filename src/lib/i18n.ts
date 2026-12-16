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

export const getDictionary = (locale: Locale): Promise<Dictionary> => dictionaries[locale]();

/** Pick the text for a locale from a localized JSON field like { en, ru }. */
export function t(value: unknown, locale: Locale): string {
  if (value && typeof value === "object") {
    const v = value as Record<string, string>;
    return v[locale] ?? v[defaultLocale] ?? Object.values(v)[0] ?? "";
  }
  return typeof value === "string" ? value : "";
}
