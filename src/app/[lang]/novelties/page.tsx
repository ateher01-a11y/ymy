import { getFavoriteIds } from "@/lib/cart";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, pageCopy, t, type Dictionary, type Locale } from "@/lib/i18n";
import { sectionTiles } from "@/lib/queries";
import { ProductTile, TileGrid } from "@/components/site/product-tile";
import { EmptyNote, PageTitle } from "@/components/site/blocks";
import { sectionMeta } from "@/lib/seo";
import { ListLd, PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/novelties", (d) => d.seo.novelties);

export default async function Novelties({ params }: PageProps<"/[lang]/novelties">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "novelties");
  return (
    <div>
      <PageLd lang={lang} dict={dict} path="/novelties" name={dict.site.menu.novelties} type="CollectionPage" />
      <PageTitle>{copy.h1 ?? dict.site.menu.novelties}</PageTitle>
      {copy.intro && <p className="-mt-4 mb-8 max-w-3xl text-[17px] leading-7 text-slate-700">{copy.intro}</p>}
      <Suspense fallback={<List lang={lang} dict={dict} />}><List lang={lang} dict={dict} live /></Suspense>
    </div>
  );
}

/** The tiles from a cached read; prerendered without favourites as the fallback of the visitor's own list. */
async function List({ lang, dict, live = false }: { lang: Locale; dict: Dictionary; live?: boolean }) {
  const { at, products } = await sectionTiles("new", lang);
  const favs = live ? await getFavoriteIds() : new Set<string>();
  if (!products.length) return <EmptyNote dict={dict} />;
  return <>{!live && <ListLd lang={lang} name={dict.site.menu.novelties} items={products.map((p) => ({ path: `/products/${p.slug}`, name: t(p.name, lang) }))} />}<TileGrid>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} now={at} />)}</TileGrid></>;
}
