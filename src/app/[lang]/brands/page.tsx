import { slugBase } from "@/lib/slug";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getBrands } from "@/lib/queries";
import { EmptyNote, NameTile, PageTitle } from "@/components/site/blocks";
import { sectionMeta } from "@/lib/seo";

export const generateMetadata = sectionMeta("/brands", (d) => d.seo.brands);

export default async function Brands({ params }: PageProps<"/[lang]/brands">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.site.brandsTitle}</PageTitle>
      <Suspense fallback={<div className="h-40" />}><List lang={lang} dict={dict} /></Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const brands = await getBrands();
  if (!brands.length) return <EmptyNote dict={dict} invite={lang} />;
  return (
    <div className="flex flex-wrap gap-3">
      {brands.map((b) => (
        <NameTile key={b.name} href={`/${lang}/brands/${slugBase(b.name)}`} name={b.name} logoUrl={b.logoUrl} lang={lang} sub={`${b.count} ${dict.site.productsCount}`} />
      ))}
    </div>
  );
}
