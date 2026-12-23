import "server-only";
import { slugBase } from "@/lib/slug";
import { urlKey } from "@/lib/slug";
/**
 * Sitemaps: one per language (and page of 5 000 products), each URL with hreflang alternates for all
 * languages and product pictures, so search engines index every translation and image.
 */
import { connection } from "next/server";
import { db, visibleProductSql } from "@/lib/db";
import { openTrips } from "@/lib/trips";
import { locales, type Locale } from "@/lib/i18n";
import { siteBase } from "@/lib/seo";
import { HS_CHAPTERS } from "@/data/hs-chapters";
import { countryCodes } from "@/lib/countries";
import { countriesWithTariff } from "@/lib/export-market";
import { CITIES } from "@/lib/geo";
import { goodsTree, productCounts } from "@/lib/goods";

export const PER_FILE = 5000;
const SECTIONS = ["", "/catalog", "/suppliers", "/producers", "/brands", "/rfq", "/logistics", "/freight", "/exchanges", "/blog", "/faq", "/hits", "/novelties", "/promos", "/developers", "/assistant", "/info/about", "/info/contacts", "/info/how", "/info/terms", "/info/privacy", "/info/returns", "/pricing", "/check", "/tools", "/export", "/schedules", "/track", "/freight/index", "/freight/tenders", "/insurance", "/finance", "/hs", "/ports", "/countries", "/incoterms"];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Entry = { path: string; lastmod?: Date; priority?: number; changefreq?: string; images?: string[]; langs?: string[] };

/** How many sitemap files a language needs (products split by PER_FILE). */
export async function sitemapFiles() {
  await connection();
  const products = await db.product.count({ where: { published: true, company: { blocked: false, demo: false } } });
  const pages = Math.max(1, Math.ceil(products / PER_FILE));
  return locales.flatMap((l) => Array.from({ length: pages }, (_, i) => `${l}-${i + 1}.xml`));
}

/** Demo companies and their goods never go in, also while the admin shows them on the site. */
export async function sitemapEntries(lang: Locale, page: number): Promise<Entry[]> {
  await connection();
  const products = await db.product.findMany({
    where: { published: true, company: { blocked: false, demo: false } },
    select: { slug: true, updatedAt: true, images: true },
    orderBy: { id: "asc" },
    skip: (page - 1) * PER_FILE,
    take: PER_FILE,
  });
  if (page > 1) return products.map((p) => ({ path: `/products/${p.slug}`, lastmod: p.updatedAt, priority: 0.8, changefreq: "daily", images: p.images }));
  const visible = await visibleProductSql();
  const [companies, posts, rfqs, cats, brands, lanes, hs4, producerCountries, tariffs] = await Promise.all([
    db.company.findMany({ where: { blocked: false, demo: false, OR: [{ products: { some: { published: true } } }, { type: { in: ["CARRIER", "TERMINAL"] } }] }, select: { id: true, slug: true, updatedAt: true } }),
    db.post.findMany({ where: { published: true, OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] }, select: { slug: true, updatedAt: true, cover: true, topic: true, langs: true } }),
    db.rfq.findMany({ where: { status: "OPEN", closesAt: { gt: new Date() }, buyer: { demo: false } }, select: { id: true, slug: true, createdAt: true } }),
    Promise.all([goodsTree(), productCounts()]),
    db.product.findMany({ where: { published: true, brand: { not: null }, company: { blocked: false, demo: false } }, select: { brand: true }, distinct: ["brand"] }),
    db.logisticsOffer.groupBy({ by: ["originCountry", "destCountry"], where: openTrips() }),
    db.$queryRaw<{ code: string }[]>`SELECT DISTINCT substr("hsCode", 1, 4) AS code FROM "Product" WHERE published AND ${visible} AND length("hsCode") >= 4`,
    // Producer directory: the list per country is indexed; unclaimed company pages are noindex and stay out.
    db.producer.groupBy({ by: ["country"], where: { hidden: false, companyId: null } }),
    db.tariffImport.findMany({ where: { status: "OK" }, select: { territory: true } }),
  ]);
  const countries = [...new Set(CITIES.map((c) => c.country))];
  return [
    ...SECTIONS.map((s) => ({ path: s, priority: s === "" ? 1 : 0.7, changefreq: "daily" })),
    // Sections and groups always; a kind of goods once it has offers (its page is noindex before that).
    ...cats[0].all.filter((c) => !c.hsCodes.length || cats[1].get(c.slug)).map((c) => ({ path: `/catalog/${c.slug}`, priority: 0.7, changefreq: "daily" })),
    ...products.map((p) => ({ path: `/products/${p.slug}`, lastmod: p.updatedAt, priority: 0.8, changefreq: "daily", images: p.images })),
    ...companies.map((c) => ({ path: `/companies/${urlKey(c)}`, lastmod: c.updatedAt, priority: 0.6, changefreq: "weekly" })),
    ...brands.map((b) => ({ path: `/brands/${slugBase(b.brand!)}`, priority: 0.4, changefreq: "weekly" })),
    ...posts.filter((p) => !p.langs.length || p.langs.includes(lang)).map((p) => ({ path: `/blog/${p.slug}`, lastmod: p.updatedAt, priority: p.topic ? 0.6 : 0.5, changefreq: "monthly", images: p.cover ? [p.cover] : [], langs: p.langs })),
    ...rfqs.map((r) => ({ path: `/rfq/${urlKey(r)}`, lastmod: r.createdAt, priority: 0.6, changefreq: "daily" })),
    // Reference pages: HS chapters and headings with goods, ports, countries, lanes with carriers' trips.
    ...Object.keys(HS_CHAPTERS).map((c) => ({ path: `/hs/${c}`, priority: 0.5, changefreq: "weekly" })),
    ...hs4.map((h) => ({ path: `/hs/${h.code}`, priority: 0.5, changefreq: "weekly" })),
    ...CITIES.filter((c) => c.port).map((c) => ({ path: `/ports/${c.id}`, priority: 0.4, changefreq: "weekly" })),
    ...producerCountries.map((c) => ({ path: `/producers?country=${c.country.toLowerCase()}`, priority: 0.5, changefreq: "weekly" })),
    ...countries.map((c) => ({ path: `/countries/${c.toLowerCase()}`, priority: 0.5, changefreq: "weekly" })),
    ...countriesWithTariff(countryCodes, tariffs.map((x) => x.territory)).map((c) => ({ path: `/export/${c.toLowerCase()}`, priority: 0.5, changefreq: "weekly" })),
    ...lanes.filter((l) => l.originCountry !== l.destCountry).map((l) => ({ path: `/routes/${l.originCountry.toLowerCase()}-${l.destCountry.toLowerCase()}`, priority: 0.5, changefreq: "weekly" })),
  ];
}

export function sitemapXml(lang: Locale, entries: Entry[]) {
  const base = siteBase();
  const abs = (u: string) => (u.startsWith("http") ? u : `${base}${u}`);
  const rows = entries.map((e) => {
    const ls = e.langs?.length ? locales.filter((l) => e.langs!.includes(l)) : locales;
    const def = ls.includes("en") ? "en" : ls[0];
    const alt = [...ls.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(`${base}/${l}${e.path}`)}"/>`), `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(`${base}/${def}${e.path}`)}"/>`].join("");
    const img = (e.images ?? []).slice(0, 5).map((i) => `<image:image><image:loc>${esc(abs(i.replace("{lang}", lang)))}</image:loc></image:image>`).join("");
    return `<url><loc>${esc(`${base}/${lang}${e.path}`)}</loc>${e.lastmod ? `<lastmod>${e.lastmod.toISOString()}</lastmod>` : ""}${e.changefreq ? `<changefreq>${e.changefreq}</changefreq>` : ""}${e.priority != null ? `<priority>${e.priority}</priority>` : ""}${alt}${img}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${rows.join("\n")}\n</urlset>\n`;
}
