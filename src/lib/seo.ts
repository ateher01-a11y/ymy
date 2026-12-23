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
/** hreflang links; a page that exists only in some languages lists only those (x-default = English, else the first). */
export function languageAlternates(path: string, langs?: string[]) {
  const ls = langs?.length ? locales.filter((l) => langs.includes(l)) : locales;
  return { ...Object.fromEntries(ls.map((l) => [l, `/${l}${path}`])), "x-default": `/${ls.includes("en" as never) ? "en" : ls[0]}${path}` };
}

/**
 * Plain text for meta descriptions: no line breaks, at most ~160 characters. A long text ends on its last whole sentence
 * (or on a whole word when the first sentence is already too long), never with "…": search engines show a cut snippet as broken.
 */
export function clip(text: string | null | undefined, max = 160) {
  const s = (text ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max + 1);
  const end = Math.max(...[". ", "! ", "? ", "。", "؟ "].map((m) => head.lastIndexOf(m)));
  if (end >= max * 0.5) return head.slice(0, end + 1).trim();
  return head.slice(0, max).replace(/\s+\S*$/, "").replace(/[\s,;:(–—-]+$/, "");
}

/** A description from sentences: adds them in order while the text stays within `max`, skipping one that doesn't fit. */
export function sentences(parts: (string | null | undefined | false)[], max = 160) {
  let out = "";
  for (const part of parts) {
    if (!part) continue;
    const next = out ? `${out} ${part}` : part;
    if (next.length <= max) out = next;
  }
  return out;
}

export function pageMeta(o: { lang: Locale; path: string; title: string; description?: string; images?: string[]; type?: "website" | "article" | "product"; noindex?: boolean; absoluteTitle?: boolean; langs?: string[] }): Metadata {
  const url = `/${o.lang}${o.path}`;
  const description = clip(o.description);
  // Every page gets a share picture: its own, else the site card drawn by app/[lang]/opengraph-image.
  const own = (o.images ?? []).filter(Boolean).slice(0, 4);
  const images = own.length ? own : [`/${o.lang}/opengraph-image`];
  return {
    title: o.absoluteTitle ? { absolute: o.title } : o.title,
    description: description || undefined,
    alternates: { canonical: url, languages: languageAlternates(o.path, o.langs), types: { "text/markdown": `/md${url.split("?")[0]}` } },
    openGraph: {
      // Next.js has no og:type "product": product pages add it in products/[slug]/layout.tsx.
      ...(o.type === "product" ? {} : { type: o.type ?? "website" }),
      siteName: site.brand,
      title: o.title,
      description: description || undefined,
      url,
      locale: OG_LOCALE[o.lang],
      alternateLocale: locales.filter((l) => l !== o.lang && (!o.langs?.length || o.langs.includes(l))).map((l) => OG_LOCALE[l]),
      ...(images.length ? { images } : {}),
    },
    twitter: { card: images.length ? "summary_large_image" : "summary", title: o.title, description: description || undefined, ...(images.length ? { images } : {}) },
    ...(o.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** The next pages of a list are pages of their own (?page=2): each one names itself as canonical. */
export function pagedPath(path: string, page: unknown) {
  const n = typeof page === "string" ? Math.floor(Number(page)) : 1;
  return n > 1 && n < 10_000 ? `${path}?page=${n}` : path;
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

/** The same for a list with pages. */
export function listMeta(path: string, pick: (d: Dictionary) => { title: string; description?: string }) {
  return async function generateMetadata({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
    const { lang } = await params;
    if (!hasLocale(lang)) return {};
    const m = pick(await getDictionary(lang));
    return pageMeta({ lang, path: pagedPath(path, (await searchParams).page), ...m });
  };
}

/** generateMetadata for a private or service page (cart, sign-in, forms, chats): its own title, kept out of search results. */
export function privateMeta(pick: (d: Dictionary) => string) {
  return async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
    const { lang } = await params;
    if (!hasLocale(lang)) return {};
    return { title: pick(await getDictionary(lang)), robots: { index: false, follow: true } };
  };
}

/**
 * Languages whose reference and catalog pages are prerendered at build (Russian for Yandex and the home market,
 * English as x-default). The other languages render on their first visit and are then cached like the prerendered
 * ones, so the build stays short while every language still gets its content in the first HTML.
 */
export const PRERENDER_LANGS: readonly string[] = ["ru", "en"];
export const prerendered = (lang: string) => PRERENDER_LANGS.includes(lang);
