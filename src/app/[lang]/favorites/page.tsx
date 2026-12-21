import { privateMeta } from "@/lib/seo";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getFavorites } from "@/lib/cart";
import { ProductTile, TileGrid } from "@/components/site/product-tile";
import { EmptyNote, PageTitle } from "@/components/site/blocks";

export const generateMetadata = privateMeta((d) => d.site.favorites);

export default async function Favorites({ params }: PageProps<"/[lang]/favorites">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.site.favorites}</PageTitle>
      <Suspense fallback={<div className="h-80" />}><List lang={lang} dict={dict} /></Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const products = await getFavorites();
  if (!products.length) return <EmptyNote dict={dict} />;
  return <TileGrid>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav />)}</TileGrid>;
}
