import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { countryCodes } from "@/lib/countries";
import { tariffTerritories } from "@/lib/reference";
import { VAT } from "@/lib/duties";
import { countriesWithTariff, FEATURED, marketOf } from "@/lib/export-market";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatNumber } from "@/lib/money";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/export">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = (await getDictionary(lang)).bx.export;
  const copy = await pageCopy(lang, "export");
  return pageMeta({ lang, path: "/export", title: copy.title ?? t.hubTitle, description: copy.description ?? t.hubText });
}

/** Export by country: the choice of the market. Rendered from a cached read, so both lists are in the first HTML. */
export default async function ExportPage({ params }: PageProps<"/[lang]/export">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.bx.export;
  const copy = await pageCopy(lang, "export");
  return (
    <div className="space-y-10">
      <header>
        <nav className="text-sm text-muted" aria-label="breadcrumbs"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {t.menu}</nav>
        <h1 className="mt-3 text-[30px] leading-tight text-black">{copy.h1 ?? t.hubTitle}</h1>
        <p className="mt-2 max-w-3xl text-muted">{copy.intro ?? t.hubText}</p>
      </header>
      <section>
        <h2 className="text-2xl text-navy">{t.hubFeatured}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" data-testid="exp-featured">
          {FEATURED.map((c) => (
            <Link key={c} href={`/${lang}/export/${c.toLowerCase()}`} className="border border-line bg-white p-4 hover:border-brand">
              <span className="block text-lg text-navy">{countryName(c, lang)}</span>
              <span className="mt-1 block text-xs text-muted">{VAT[c] ? t.hubVat.replace("{pct}", formatNumber(VAT[c], lang)) : t.hubNoVat}</span>
              {marketOf(c) && <span className="block text-xs text-muted">{t.hubOwn}</span>}
            </Link>
          ))}
        </div>
      </section>
      <Countries lang={lang} t={t} />
    </div>
  );
}

async function Countries({ lang, t }: { lang: Locale; t: Dictionary["bx"]["export"] }) {
  const known = countriesWithTariff(countryCodes, await tariffTerritories());
  const list = (codes: string[]) => (
    <ul className="mt-3 columns-2 gap-6 text-sm sm:columns-3 lg:columns-5">
      {codes.map((c) => [c, countryName(c, lang)]).sort((a, b) => a[1].localeCompare(b[1], lang)).map(([c, name]) => (
        <li key={c} className="break-inside-avoid py-1"><Link href={`/${lang}/export/${c.toLowerCase()}`} className="text-brand hover:underline">{name}</Link></li>
      ))}
    </ul>
  );
  return (
    <>
      <section data-testid="exp-known">
        <h2 className="text-2xl text-navy">{t.hubTariff}</h2>
        {list(known)}
      </section>
      <details>
        <summary className="cursor-pointer text-lg text-navy">{t.hubOther}</summary>
        {list(countryCodes.filter((c) => !known.includes(c)))}
      </details>
    </>
  );
}
