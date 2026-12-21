import { urlKey } from "@/lib/slug";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import Link from "next/link";
import { getSuppliers } from "@/lib/queries";
import { EmptyNote, PageTitle, flag } from "@/components/site/blocks";
import { VerifiedBadge } from "@/components/cards";
import { countryName } from "@/lib/money";
import { t } from "@/lib/i18n";
import { sectionMeta } from "@/lib/seo";

export const generateMetadata = sectionMeta("/suppliers", (d) => d.seo.suppliers);

export default async function Suppliers({ params, searchParams }: PageProps<"/[lang]/suppliers">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.site.suppliersTitle}</PageTitle>
      <Suspense fallback={<div className="h-40" />}><List lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function List({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const list = await getSuppliers({ q });
  if (!list.length) return <EmptyNote dict={dict} invite={lang} />;
  return (
    <div className="divide-y divide-line border-y border-line">
      {list.map((c) => (
        <Link key={c.id} href={`/${lang}/companies/${urlKey(c)}`} className="flex flex-wrap items-center gap-6 px-2 py-5 hover:bg-tile-light">
          <div className="flex h-16 w-28 shrink-0 items-center justify-center border border-line bg-white p-2 text-center text-sm font-bold text-navy">
            {c.logoUrl ? <img src={c.logoUrl} alt="" className="max-h-full max-w-full object-contain" /> : c.name.slice(0, 18)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-lg font-medium text-black">
              {c.name} {c.verified && <VerifiedBadge label={dict.catalog.verified} />}
            </div>
            <div className="text-sm text-muted">
              {flag(c.country)} {countryName(c.country, lang)}{c.city ? `, ${c.city}` : ""} · {dict.auth.types[c.type]}
            </div>
            {c.description != null && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{t(c.description, lang)}</p>}
          </div>
          <div className="text-end text-sm text-muted">
            <div className="text-2xl font-bold text-brand">{c._count.products}</div>
            {dict.site.productsCount}
          </div>
        </Link>
      ))}
    </div>
  );
}
