import { connection } from "next/server";
import { hasLocale } from "@/lib/i18n";
import { blogMd, catalogMd, companyMd, productMd, rfqMd } from "@/lib/agent/markdown";

/**
 * Markdown copies of pages for AI agents: /md/{lang}/products/{slug}, /md/{lang}/companies/{id}, /md/{lang}/rfq/{id},
 * /md/{lang}/catalog/{category}, /md/{lang}/blog/{slug}. Pages also answer "Accept: text/markdown" (see proxy).
 */
export async function GET(request: Request, { params }: RouteContext<"/md/[...path]">) {
  await connection();
  const { path } = await params;
  const [lang, kind, id] = path;
  const url = new URL(request.url);
  if (!lang || !hasLocale(lang)) return notFound();
  let md: string | null = null;
  if (kind === "products" && id) md = await productMd(decodeURIComponent(id), lang, { city: url.searchParams.get("city"), qty: Number(url.searchParams.get("qty")) || null });
  else if (kind === "companies" && id) md = await companyMd(id, lang);
  else if (kind === "rfq" && id) md = await rfqMd(id, lang);
  else if (kind === "blog" && id) md = await blogMd(decodeURIComponent(id), lang);
  else if (kind === "catalog" || kind === undefined) md = await catalogMd(lang, id ?? url.searchParams.get("category"));
  if (!md) return notFound();
  return new Response(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=600",
      "access-control-allow-origin": "*",
      // The HTML page is the one to index; this copy is for reading by machines.
      "x-robots-tag": "noindex",
      link: `<${url.origin}/${path.join("/")}>; rel="canonical"`,
    },
  });
}

const notFound = () => new Response("# Not found\n", { status: 404, headers: { "content-type": "text/markdown; charset=utf-8" } });
