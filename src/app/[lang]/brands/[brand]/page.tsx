import { getFavoriteIds } from "@/lib/cart";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getBrandBySlug, getProductsByBrand } from "@/lib/queries";
import { ProductTile, TileGrid } from "@/components/site/product-tile";
import { EmptyNote, PageTitle } from "@/components/site/blocks";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { ListLd, PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/brands/[brand]">): Promise<Metadata> {
  const { lang, brand } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, b] = await Promise.all([getDictionary(lang), getBrandBySlug(brand)]);
  if (!b) return { robots: { index: false } };
  const fill = (x: string) => x.replaceAll("{name}", b.name).replaceAll("{count}", String(b.count));
  return pageMeta({ lang, path: `/brands/${brand}`, title: fill(dict.seo.brand.title), description: fill(dict.seo.brand.description) });
}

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
  const [dict, b] = await Promise.all([getDictionary(lang), getBrandBySlug(brand)]);
  if (!b) notFound();
  const name = b.name;
  return (
    <div>
      <PageLd lang={lang} dict={dict} path={`/brands/${brand}`} name={name} type="CollectionPage" parents={[{ path: "/brands", name: dict.site.brandsTitle }]} />
      <PageTitle>{dict.site.brandsTitle}: {name}</PageTitle>
      <List lang={lang} dict={dict} name={name} />
    </div>
  );
}

async function List({ lang, dict, name }: { lang: Locale; dict: Dictionary; name: string }) {
  const products = await getProductsByBrand(name);
  const favs = await getFavoriteIds();
  if (!products.length) return <EmptyNote dict={dict} />;
  return <><ListLd lang={lang} name={name} items={products.map((p) => ({ path: `/products/${p.slug}`, name: t(p.name, lang) }))} /><TileGrid>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileGrid></>;
}
