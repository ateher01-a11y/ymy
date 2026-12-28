import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { productsByOrigin } from "@/lib/reference";
import { CITIES } from "@/lib/geo";
import { getDictionary, hasLocale, pageCopy } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { pageMeta } from "@/lib/seo";
import { ListLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/countries">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const r = (await getDictionary(lang)).bx.ref;
  const copy = await pageCopy(lang, "countries");
  return pageMeta({ lang, path: "/countries", title: copy.title ?? r.countriesTitle, description: copy.description ?? r.countriesIntro });
}

/* Rendered from a cached count outside any <Suspense>: the list of countries is in <main> of the first HTML response. */
export default async function CountriesPage({ params }: PageProps<"/[lang]/countries">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  const copy = await pageCopy(lang, "countries");
  const n = new Map(await productsByOrigin());
  const all = [...new Set([...CITIES.map((c) => c.country), ...n.keys()])].sort((a, b) => countryName(a, lang).localeCompare(countryName(b, lang), lang));
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ label: r.countriesTitle }]} />
      <ListLd lang={lang} name={r.countriesTitle} items={all.map((c) => ({ path: `/countries/${c.toLowerCase()}`, name: countryName(c, lang) }))} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{copy.h1 ?? r.countriesTitle}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{copy.intro ?? r.countriesIntro}</p>
      </div>
      <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4" data-testid="countries">
        {all.map((c) => (
          <li key={c} className="flex justify-between border-b border-line py-1.5">
            <Link href={`/${lang}/countries/${c.toLowerCase()}`} className="hover:text-brand">{countryName(c, lang)}</Link>
            {n.get(c) ? <span className="text-xs text-muted">{n.get(c)}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
