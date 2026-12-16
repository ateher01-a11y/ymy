import "server-only";

export const locales = ["en", "ru"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

const dictionaries = {
  en: () => import("@/dictionaries/en.json").then((m) => m.default),
  ru: () => import("@/dictionaries/ru.json").then((m) => m.default),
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
