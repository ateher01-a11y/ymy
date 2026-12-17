import "server-only";
/**
 * Search and AI-answer visibility: canonical URLs, hreflang alternates for all 10 languages, Open Graph,
 * and helpers for page metadata. Structured data (schema.org JSON-LD) is built in lib/structured-data.
 */
import type { Metadata } from "next";
import { site } from "@/config/site";
import { getDictionary, hasLocale, locales, type Dictionary, type Locale } from "@/lib/i18n";
import { siteBase } from "@/lib/agent/offers";

export { siteBase };

const OG_LOCALE: Record<Locale, string> = { en: "en_US", ru: "ru_RU", zh: "zh_CN", de: "de_DE", es: "es_ES", it: "it_IT", fr: "fr_FR", tr: "tr_TR", ar: "ar_AE", pt: "pt_BR" };

/** Same page in every language, plus x-default (English) for search engines. */
export function languageAlternates(path: string) {
  return { ...Object.fromEntries(locales.map((l) => [l, `/${l}${path}`])), "x-default": `/en${path}` };
}

/** Plain text for meta descriptions: no line breaks, at most ~160 characters, cut on a word. */
export function clip(text: string | null | undefined, max = 160) {
  const s = (text ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

export function pageMeta(o: { lang: Locale; path: string; title: string; description?: string; images?: string[]; type?: "website" | "article"; noindex?: boolean; absoluteTitle?: boolean }): Metadata {
  const url = `/${o.lang}${o.path}`;
  const description = clip(o.description);
  const images = (o.images ?? []).filter(Boolean).slice(0, 4);
  return {
    title: o.absoluteTitle ? { absolute: o.title } : o.title,
    description: description || undefined,
    alternates: { canonical: url, languages: languageAlternates(o.path), types: { "text/markdown": `/md${url}` } },
    openGraph: {
      type: o.type ?? "website",
      siteName: site.brand,
      title: o.title,
      description: description || undefined,
      url,
      locale: OG_LOCALE[o.lang],
      alternateLocale: locales.filter((l) => l !== o.lang).map((l) => OG_LOCALE[l]),
      ...(images.length ? { images } : {}),
    },
    twitter: { card: images.length ? "summary_large_image" : "summary", title: o.title, description: description || undefined, ...(images.length ? { images } : {}) },
    ...(o.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** generateMetadata for a section page whose title and description come from the dictionary's "seo" block. */
export function sectionMeta(path: string, pick: (d: Dictionary) => { title: string; description?: string }) {
  return async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
    const { lang } = await params;
    if (!hasLocale(lang)) return {};
    const m = pick(await getDictionary(lang));
    return pageMeta({ lang, path, ...m });
  };
}
