import { getFavoriteIds } from "@/lib/cart";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getProductsByBrand } from "@/lib/queries";
import { ProductTile, TileGrid } from "@/components/site/product-tile";
import { EmptyNote, PageTitle } from "@/components/site/blocks";

export default async function BrandPage({ params }: PageProps<"/[lang]/brands/[brand]">) {
  return (
    <Suspense fallback={<div className="h-80" />}>
      <Brand params={params} />
    </Suspense>
  );
}

async function Brand({ params }: { params: PageProps<"/[lang]/brands/[brand]">["params"] }) {
  const { lang, brand } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const name = decodeURIComponent(brand);
  return (
    <div>
      <PageTitle>{dict.site.brandsTitle}: {name}</PageTitle>
      <List lang={lang} dict={dict} name={name} />
    </div>
  );
}

async function List({ lang, dict, name }: { lang: Locale; dict: Dictionary; name: string }) {
  const products = await getProductsByBrand(name);
  const favs = await getFavoriteIds();
  if (!products.length) return <EmptyNote dict={dict} />;
  return <TileGrid>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileGrid>;
}
