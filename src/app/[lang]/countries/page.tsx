import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { db } from "@/lib/db";
import { CITIES } from "@/lib/geo";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { pageMeta } from "@/lib/seo";
import { ListLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/countries">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const r = (await getDictionary(lang)).bx.ref;
  return pageMeta({ lang, path: "/countries", title: r.countriesTitle, description: r.countriesIntro });
}

export default function CountriesPage(props: PageProps<"/[lang]/countries">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-200" />}>
      <CountriesPageBody {...props} />
    </Suspense>
  );
}

async function CountriesPageBody({ params }: PageProps<"/[lang]/countries">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  const rows = await db.product.groupBy({ by: ["originCountry"], where: { published: true }, _count: true });
  const n = new Map(rows.map((x) => [x.originCountry, x._count]));
  const all = [...new Set([...CITIES.map((c) => c.country), ...n.keys()])].sort((a, b) => countryName(a, lang).localeCompare(countryName(b, lang), lang));
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ label: r.countriesTitle }]} />
      <ListLd lang={lang} name={r.countriesTitle} items={all.map((c) => ({ path: `/countries/${c.toLowerCase()}`, name: countryName(c, lang) }))} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{r.countriesTitle}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{r.countriesIntro}</p>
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
