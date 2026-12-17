import { getFavoriteIds } from "@/lib/cart";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getPromos } from "@/lib/queries";
import { ProductTile, TileGrid } from "@/components/site/product-tile";
import { EmptyNote, PageTitle } from "@/components/site/blocks";
import { sectionMeta } from "@/lib/seo";

export const generateMetadata = sectionMeta("/promos", (d) => d.seo.promos);

export default async function Promos({ params }: PageProps<"/[lang]/promos">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.site.menu.promos}</PageTitle>
      <Suspense fallback={<div className="h-80" />}><List lang={lang} dict={dict} /></Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const products = await getPromos();
  const favs = await getFavoriteIds();
  if (!products.length) return <EmptyNote dict={dict} />;
  return <TileGrid>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileGrid>;
}
