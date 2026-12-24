import { urlKey } from "@/lib/slug";
import { privateMeta } from "@/lib/seo";
import { getFavoriteIds } from "@/lib/cart";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getProducts, getSuppliers } from "@/lib/queries";
import { ProductTile, TileGrid, Zagolovok } from "@/components/site/product-tile";
import { GoodsChips } from "@/components/site/goods-tree";
import { ItemsSection, SearchNote } from "@/components/site/producer-items";
import { goodsTree } from "@/lib/goods";
import { ITEMS_PER_PAGE, findItems, itemCounts } from "@/lib/producer-items";
import { planCategories, searchPlan } from "@/lib/search";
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
  if (scope === "rfq") redirect(`/${lang}/rfq${qs}`);
  if (scope === "logistics") redirect(`/${lang}/logistics${qs}`);

  const [products, suppliers, goods, plan, tree, counts, favs] = await Promise.all([
    getProducts({ q, take: 40 }), getSuppliers({ q, take: 12 }), findItems({ lang, q }), searchPlan(q), goodsTree(), itemCounts(), getFavoriteIds(),
  ]);
  const matches = plan ? planCategories(tree, plan) : [];
  // Goods that are only close to the request are shown when no seller has the asked ones.
  const items = products.length > 0 && goods.match !== "exact" ? [] : goods.items;
  const tabs = (
    <nav className="flex flex-wrap gap-2 text-sm" data-testid="search-tabs">
      {(["catalog", "suppliers", "rfq", "logistics"] as const).map((k) => <Link key={k} href={`/${lang}/${k}${qs}`} className="border border-line px-3 py-2 text-brand hover:bg-brand hover:text-white">{dict.site.scope[k]}: {q}</Link>)}
    </nav>
  );
  if (!products.length && !suppliers.length && !items.length) return <div className="space-y-6">{tabs}<EmptyNote dict={dict} rfq={`/${lang}/rfq/new?${new URLSearchParams({ title: q })}`} /></div>;
  return (
    <div className="space-y-12">
      <div className="space-y-6">
        {tabs}
        {q && <SearchNote lang={lang} dict={dict} q={q} fixed={plan?.fixed} match={products.length ? "exact" : goods.match} />}
        {matches.length > 0 && <div data-testid="goods-matches"><h2 className="mb-3 font-medium">{dict.goods.matches}</h2><GoodsChips lang={lang} list={matches} counts={counts} /></div>}
      </div>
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
      {items.length > 0 && <ItemsSection lang={lang} dict={dict} tree={tree} items={items} total={goods.total} page={1} perPage={ITEMS_PER_PAGE} pageHref={(n) => `/${lang}/catalog?${new URLSearchParams({ q, ...(n > 1 ? { mp: String(n) } : {}) })}#producer-goods`} converted />}
    </div>
  );
}
