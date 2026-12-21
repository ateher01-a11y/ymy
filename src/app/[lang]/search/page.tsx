import { urlKey } from "@/lib/slug";
import { privateMeta } from "@/lib/seo";
import { getFavoriteIds } from "@/lib/cart";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getProducts, getSuppliers } from "@/lib/queries";
import { ProductTile, TileGrid, Zagolovok } from "@/components/site/product-tile";
import { EmptyNote, NameTile, PageTitle } from "@/components/site/blocks";

// Search results pages are endless variations: crawl the links, keep them out of the index.
export const generateMetadata = privateMeta((d) => d.site.searchResults);

export default async function Search({ params, searchParams }: PageProps<"/[lang]/search">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.site.searchResults}</PageTitle>
      <Suspense fallback={<div className="h-80" />}><Results lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Results({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const scope = typeof sp.t === "string" ? sp.t : "all";
  const qs = q ? `?q=${encodeURIComponent(q)}` : "";
  if (scope === "catalog") redirect(`/${lang}/catalog${qs}`);
  if (scope === "suppliers") redirect(`/${lang}/suppliers${qs}`);
  if (scope === "rfq") redirect(`/${lang}/rfq`);
  if (scope === "logistics") redirect(`/${lang}/logistics`);

  const [products, suppliers] = await Promise.all([getProducts({ q, take: 40 }), getSuppliers({ q, take: 12 })]);
  const favs = await getFavoriteIds();
  if (!products.length && !suppliers.length) return <EmptyNote dict={dict} />;
  return (
    <div className="space-y-12">
      {suppliers.length > 0 && (
        <section>
          <Zagolovok title={dict.site.suppliersTitle} />
          <div className="flex flex-wrap gap-3">
            {suppliers.map((c) => (
              <NameTile key={c.id} href={`/${lang}/companies/${urlKey(c)}`} name={c.name} logoUrl={c.logoUrl} country={c.country} lang={lang} />
            ))}
          </div>
        </section>
      )}
      {products.length > 0 && (
        <section>
          <Zagolovok title={dict.site.scope.catalog} />
          <TileGrid>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileGrid>
        </section>
      )}
    </div>
  );
}
