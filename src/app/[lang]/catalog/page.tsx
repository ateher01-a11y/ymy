import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getCategories, getOriginCountries, getProducts } from "@/lib/queries";
import { countryName } from "@/lib/money";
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
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const active = str(sp.category);
  const q = str(sp.q);
  const origin = str(sp.origin);
  const incoterm = str(sp.incoterm);
  const [categories, products, origins] = await Promise.all([
    getCategories(),
    getProducts({ categorySlug: active, q, origin, incoterm }),
    getOriginCountries(),
  ]);
  const field = "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  const c = dict.catalog;
  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${on ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-blue-400"}`;

  return (
    <>
      <form action={`/${lang}/catalog`} className="mb-4 flex flex-wrap gap-2">
        {active && <input type="hidden" name="category" value={active} />}
        <input name="q" defaultValue={q} placeholder={c.search} className={`${field} min-w-56 flex-1`} />
        <select name="origin" defaultValue={origin ?? ""} className={field}>
          <option value="">{c.anyOrigin}</option>
          {origins.map((o) => <option key={o} value={o}>{countryName(o, lang)}</option>)}
        </select>
        <select name="incoterm" defaultValue={incoterm ?? ""} className={field}>
          <option value="">{c.anyIncoterm}</option>
          {["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"].map((i) => <option key={i}>{i}</option>)}
        </select>
        <button className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white">{c.apply}</button>
        {(q || origin || incoterm) && <Link href={`/${lang}/catalog${active ? `?category=${active}` : ""}`} className="px-2 py-2 text-sm text-slate-600 hover:underline">{c.reset}</Link>}
      </form>
      <div className="mb-6 flex flex-wrap gap-2">
        <Link href={`/${lang}/catalog`} className={chip(!active)}>{dict.catalog.all}</Link>
        {categories.map((c) => (
          <Link key={c.id} href={`/${lang}/catalog?category=${c.slug}`} className={chip(active === c.slug)}>
            {c.icon} {t(c.name, lang)}
          </Link>
        ))}
      </div>
      <p className="mb-3 text-sm text-slate-500">{c.found}: {products.length}</p>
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
