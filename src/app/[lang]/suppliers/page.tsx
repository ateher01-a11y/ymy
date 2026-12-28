import { ExampleBadge } from "@/components/site/example";
import { urlKey } from "@/lib/slug";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import Link from "next/link";
import { getSuppliers, supplierList, unclaimedProducers } from "@/lib/queries";
import { EmptyNote, PageTitle, flag } from "@/components/site/blocks";
import { VerifiedBadge } from "@/components/cards";
import { countryName } from "@/lib/money";
import { t } from "@/lib/i18n";
import { sectionMeta } from "@/lib/seo";
import { formatNumber } from "@/lib/money";
import { ListLd, PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/suppliers", (d) => d.seo.suppliers);

export default async function Suppliers({ params, searchParams }: PageProps<"/[lang]/suppliers">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "suppliers");
  return (
    <div>
      <PageLd lang={lang} dict={dict} path="/suppliers" name={dict.site.suppliersTitle} type="CollectionPage" />
      <PageTitle>{copy.h1 ?? dict.site.suppliersTitle}</PageTitle>
      {copy.intro && <p className="-mt-4 mb-8 max-w-3xl text-[17px] leading-7 text-slate-700">{copy.intro}</p>}
      <ProducersLink lang={lang} dict={dict} />
      {/* The list without a search is prerendered; a search (?q=) streams in over it. */}
      <Suspense fallback={<List lang={lang} dict={dict} />}><Search lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Search({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" && sp.q.trim() ? sp.q : undefined;
  return <List lang={lang} dict={dict} q={q} live />;
}

type Supplier = Awaited<ReturnType<typeof supplierList>>[number];

/**
 * `live`: the visitor's list (fresh, every supplier, their search); without it, the cached first suppliers, which are
 * prerendered and alone carry the list markup, so a crawler gets it once.
 */
async function List({ lang, dict, q, live = false }: { lang: Locale; dict: Dictionary; q?: string; live?: boolean }) {
  const list: Supplier[] = live ? await getSuppliers({ q }) : await supplierList(lang);
  if (!list.length) return <EmptyNote dict={dict} invite={lang} />;
  return (
    <div className="divide-y divide-line border-y border-line">
      {!live && <ListLd lang={lang} name={dict.site.suppliersTitle} items={list.filter((c) => !c.demo).map((c) => ({ path: `/companies/${urlKey(c)}`, name: c.name }))} />}
      {list.map((c) => (
        <Link key={c.id} href={`/${lang}/companies/${urlKey(c)}`} className="flex flex-wrap items-center gap-6 px-2 py-5 hover:bg-tile-light">
          <div className="flex h-16 w-28 shrink-0 items-center justify-center border border-line bg-white p-2 text-center text-sm font-bold text-navy">
            {c.logoUrl ? <img src={c.logoUrl} alt="" className="max-h-full max-w-full object-contain" /> : c.name.slice(0, 18)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-lg font-medium text-black">
              {c.name} {c.verified && <VerifiedBadge label={dict.catalog.verified} />} <ExampleBadge of={c} dict={dict} />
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

/** The directory of manufacturers that have not joined yet: a way to find a producer and send it a request. */
async function ProducersLink({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const n = await unclaimedProducers();
  if (!n) return null;
  return (
    <Link href={`/${lang}/producers`} className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-line bg-tile-light px-5 py-4 hover:border-brand" data-testid="producers-link">
      <span><strong className="text-black">{dict.producers.title}</strong> <span className="text-muted">· {dict.producers.found.replace("{n}", formatNumber(n, lang))}</span></span>
      <span className="text-brand">→</span>
    </Link>
  );
}
