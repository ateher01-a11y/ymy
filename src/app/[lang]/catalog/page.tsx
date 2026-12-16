import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getCategories, getProducts } from "@/lib/queries";
import { GridSkeleton, ProductCard } from "@/components/cards";

export default async function CatalogPage({ params, searchParams }: PageProps<"/[lang]/catalog">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">{dict.catalog.title}</h1>
      <Suspense fallback={<GridSkeleton />}>
        <Catalog lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalog({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/catalog">["searchParams"] }) {
  const sp = await searchParams;
  const active = typeof sp.category === "string" ? sp.category : undefined;
  const [categories, products] = await Promise.all([getCategories(), getProducts({ categorySlug: active })]);
  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${on ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-blue-400"}`;

  return (
    <>
      <div className="mb-6 flex flex-wrap gap-2">
        <Link href={`/${lang}/catalog`} className={chip(!active)}>{dict.catalog.all}</Link>
        {categories.map((c) => (
          <Link key={c.id} href={`/${lang}/catalog?category=${c.slug}`} className={chip(active === c.slug)}>
            {c.icon} {t(c.name, lang)}
          </Link>
        ))}
      </div>
      {products.length === 0 ? (
        <p className="text-slate-500">{dict.catalog.empty}</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => <ProductCard key={p.id} p={p} lang={lang} dict={dict} />)}
        </div>
      )}
    </>
  );
}
