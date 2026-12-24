import { siteBase } from "@/lib/seo";
import { sitemapFiles } from "@/lib/sitemap";

/** Sitemap index: one file per language (split every 5 000 products). */
export async function GET() {
  const base = siteBase();
  const now = new Date().toISOString();
  const files = await sitemapFiles();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map((f) => `<sitemap><loc>${base}/sitemaps/${f}</loc><lastmod>${now}</lastmod></sitemap>`).join("\n")}\n</sitemapindex>\n`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
