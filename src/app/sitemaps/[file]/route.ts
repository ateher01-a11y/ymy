import { hasLocale } from "@/lib/i18n";
import { sitemapEntries, sitemapXml } from "@/lib/sitemap";

/** /sitemaps/ru-1.xml: all pages of one language, with alternates in the other languages. */
export async function GET(_request: Request, { params }: RouteContext<"/sitemaps/[file]">) {
  const { file } = await params;
  const m = file.match(/^([a-z]{2})-(\d+)\.xml$/);
  if (!m || !hasLocale(m[1])) return new Response("Not found", { status: 404 });
  const entries = await sitemapEntries(m[1], Number(m[2]));
  if (!entries.length) return new Response("Not found", { status: 404 });
  return new Response(sitemapXml(m[1], entries), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
