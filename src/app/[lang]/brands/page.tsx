import { slugBase } from "@/lib/slug";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { brandList } from "@/lib/queries";
import { EmptyNote, NameTile, PageTitle } from "@/components/site/blocks";
import { sectionMeta } from "@/lib/seo";
import { ListLd, PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/brands", (d) => d.seo.brands);

export default async function Brands({ params }: PageProps<"/[lang]/brands">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "brands");
  return (
    <div>
      <PageLd lang={lang} dict={dict} path="/brands" name={dict.site.brandsTitle} type="CollectionPage" />
      <PageTitle>{copy.h1 ?? dict.site.brandsTitle}</PageTitle>
      {copy.intro && <p className="-mt-4 mb-8 max-w-3xl text-[17px] leading-7 text-slate-700">{copy.intro}</p>}
      <List lang={lang} dict={dict} />
    </div>
  );
}

/** From a cached read, outside any <Suspense>: the brands are in <main> of the first HTML response. */
async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const brands = await brandList();
  if (!brands.length) return <EmptyNote dict={dict} invite={lang} />;
  return (
    <div className="flex flex-wrap gap-3">
      <ListLd lang={lang} name={dict.site.brandsTitle} items={brands.map((b) => ({ path: `/brands/${slugBase(b.name)}`, name: b.name }))} />
      {brands.map((b) => (
        <NameTile key={b.name} href={`/${lang}/brands/${slugBase(b.name)}`} name={b.name} logoUrl={b.logoUrl} lang={lang} sub={`${b.count} ${dict.site.productsCount}`} />
      ))}
    </div>
  );
}
