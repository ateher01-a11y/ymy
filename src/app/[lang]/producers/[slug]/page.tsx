import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t as tr, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { INDUSTRY, industryName } from "@/lib/producers";
import { getSetting } from "@/lib/settings";
import { flag } from "@/components/site/blocks";
import { pageMeta, sentences } from "@/lib/seo";
import { urlKey } from "@/lib/slug";
import { JsonLd } from "@/components/site/json-ld";
import { goodsTree } from "@/lib/goods";
import { findItems, type ItemTile } from "@/lib/producer-items";
import { ItemCard } from "@/components/site/producer-items";
import { TileGrid } from "@/components/site/product-tile";
import type { GoodsTree } from "@/lib/goods";
import { producerLd } from "@/lib/structured-data";
import { Breadcrumbs } from "@/components/site/breadcrumbs";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** Products of the page in the visitor's language, else English. */
function productList(products: unknown, lang: Locale): string[] {
  const p = (products ?? {}) as Record<string, string[]>;
  return p[lang]?.length ? p[lang] : p.en ?? Object.values(p)[0] ?? [];
}

/**
 * Unclaimed pages stay out of search results (noindex, follow) until the operator turns indexing on
 * (setting "producersIndex" = "index"): thousands of template pages about companies that have not
 * joined would read as thin content and hurt the whole site; a claimed page becomes a normal supplier page.
 */
export async function generateMetadata({ params }: PageProps<"/[lang]/producers/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, p, index] = await Promise.all([getDictionary(lang), db.producer.findUnique({ where: { slug } }), getSetting("producersIndex")]);
  if (!p || p.hidden) return { robots: { index: false } };
  const t = dict.producers;
  const cn = countryName(p.country, lang);
  const inds = p.industries.slice(0, 2).map((k) => industryName(k, lang).toLowerCase()).join(", ");
  const prods = productList(p.products, lang).slice(0, 4).join(", ");
  return pageMeta({
    lang,
    path: `/producers/${p.slug}`,
    title: t.pageTitle.replace("{name}", p.name).replace("{country}", cn),
    description: sentences([t.pageDescription.replace("{name}", p.name).replace("{country}", cn).replace("{industries}", inds), prods && `${t.produces}: ${prods}.`, t.pageDescriptionTail]),
    noindex: index !== "index",
  });
}

export default function ProducerPage({ params, searchParams }: PageProps<"/[lang]/producers/[slug]">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
      <Producer params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Producer({ params, searchParams }: { params: PageProps<"/[lang]/producers/[slug]">["params"]; searchParams: PageProps<"/[lang]/producers/[slug]">["searchParams"] }) {
  await connection();
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const dict = await getDictionary(lang);
  const p = await db.producer.findUnique({ where: { slug }, include: { company: { select: { id: true, slug: true, blocked: true } } } });
  if (!p || p.hidden) notFound();
  // Claimed: the company's own page replaces this one.
  if (p.company && !p.company.blocked) permanentRedirect(`/${lang}/companies/${urlKey(p.company)}`);

  // Visits: from the invitation letter (its key in the link) they count separately, for the operator's funnel.
  const fromLetter = one(sp.k) === p.letterKey;
  await db.producer.update({ where: { id: p.id }, data: fromLetter ? { letterVisits: { increment: 1 }, lastVisitAt: new Date() } : { views: { increment: 1 } } }).catch(() => null);

  const similar = await db.producer.findMany({
    where: { hidden: false, companyId: null, country: p.country, industries: { hasSome: p.industries.slice(0, 1) }, NOT: { id: p.id } },
    orderBy: [{ heavy: "desc" }, { name: "asc" }],
    take: 8,
    select: { slug: true, name: true },
  });
  const [items, tree] = await Promise.all([findItems({ lang, producerId: p.id, take: 60 }), goodsTree()]);
  return <View lang={lang} dict={dict} p={p} items={items.items} tree={tree} similar={similar} letterKey={fromLetter ? p.letterKey : undefined} />;
}

type P = NonNullable<Awaited<ReturnType<typeof db.producer.findUnique>>>;

function View({ lang, dict, p, items, tree, similar, letterKey }: { lang: Locale; dict: Dictionary; p: P; items: ItemTile[]; tree: GoodsTree; similar: { slug: string; name: string }[]; letterKey?: string }) {
  const t = dict.producers;
  const prods = productList(p.products, lang);
  const about = tr(p.about, lang);
  const qid = p.source.startsWith("wikidata:") ? p.source.slice(9) : null;
  const site = p.website ? (p.website.startsWith("http") ? p.website : `https://${p.website}`) : null;
  const k = letterKey ? `?k=${letterKey}` : "";
  return (
    <div data-testid="producer-page">
      <JsonLd data={producerLd(p, lang, { site, about, industries: p.industries.map((x) => industryName(x, lang)), wikidata: qid })} />
      <Breadcrumbs className="mb-4" items={[
        { name: dict.supplier.home, url: `/${lang}` },
        { name: t.title, url: `/${lang}/producers` },
        { name: countryName(p.country, lang), url: `/${lang}/producers?country=${p.country.toLowerCase()}` },
        { name: p.name, url: `/${lang}/producers/${p.slug}` },
      ]} />

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div>
          <span className="inline-block border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-800" data-testid="unclaimed-badge">{t.unclaimed}</span>
          <h1 className="mt-2 text-[30px] leading-tight text-black sm:text-[36px]">{p.name}</h1>
          {p.nativeName && p.nativeName !== p.name && <div className="text-lg text-muted">{p.nativeName}</div>}
          <div className="mt-2 text-muted">
            {flag(p.country)} {countryName(p.country, lang)}{p.city ? `, ${p.city}` : ""}
            {p.founded ? ` · ${t.founded.replace("{year}", String(p.founded))}` : ""}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {p.industries.map((key) => (
              <Link key={key} href={`/${lang}/producers?country=${p.country.toLowerCase()}&industry=${key}`} className="border border-line bg-tile-light px-3 py-1 text-sm hover:border-brand">
                {industryName(key, lang)}
              </Link>
            ))}
            {[...new Set(p.industries.map((k) => INDUSTRY.get(k)?.cat).filter(Boolean))].slice(0, 1).map((cat) => (
              <Link key={cat} href={`/${lang}/catalog/${cat}`} className="px-2 py-1 text-sm text-brand hover:underline">{dict.producers.inCatalog} →</Link>
            ))}
          </div>

          {prods.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-xl text-black">{t.produces}</h2>
              <p className="text-slate-700" data-testid="producer-products">{prods.join(", ")}</p>
            </section>
          )}

          {(about || p.siteText) && (
            <section className="mt-6 space-y-3">
              <h2 className="text-xl text-black">{t.about}</h2>
              {about && <p className="text-slate-700">{about.charAt(0).toUpperCase() + about.slice(1)}</p>}
              {p.siteText && (
                <blockquote className="border-s-4 border-line ps-4 text-slate-600">
                  <span lang="" dir="auto">{p.siteText}</span>
                  <footer className="mt-1 text-xs text-muted">{t.fromSite}</footer>
                </blockquote>
              )}
            </section>
          )}

          <section className="mt-6 text-sm">
            <h2 className="mb-2 text-xl text-black">{t.contacts}</h2>
            {site && <p>{t.website}: <a href={site} target="_blank" rel="nofollow noopener noreferrer" className="text-brand hover:underline">{p.domain ?? p.website}</a></p>}
            {items.length === 0 && <p className="mt-2 text-muted">{t.noPrices}</p>}
          </section>

          <div className="mt-8 border border-line p-5">
            <h2 className="text-lg font-semibold text-black">{t.buyTitle}</h2>
            <p className="mt-1 text-sm text-slate-600">{t.buyText}</p>
            <Link href={`/${lang}/rfq/new`} className="mt-3 inline-block bg-brand px-5 py-2 text-white">{t.buyCta}</Link>
          </div>

          {items.length > 0 && (
            <section className="mt-8" data-testid="producer-items">
              <h2 className="mb-2 text-xl text-black">{dict.producerItems.title}</h2>
              <p className="mb-4 text-sm text-muted">{dict.producerItems.note}</p>
              <TileGrid>{items.map((i) => <ItemCard key={i.id} i={i} tree={tree} lang={lang} dict={dict} />)}</TileGrid>
            </section>
          )}

          {similar.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-2 text-lg text-black">{t.similar.replace("{industry}", industryName(p.industries[0], lang).toLowerCase()).replace("{country}", countryName(p.country, lang))}</h2>
              <ul className="grid gap-1 text-sm sm:grid-cols-2">
                {similar.map((s) => <li key={s.slug}><Link href={`/${lang}/producers/${s.slug}`} className="hover:text-brand">{s.name}</Link></li>)}
              </ul>
            </section>
          )}

          <p className="mt-8 text-xs text-muted">
            {t.sourceNote}{" "}
            {qid ? <a href={`https://www.wikidata.org/wiki/${qid}`} target="_blank" rel="nofollow noopener noreferrer" className="underline">Wikidata {qid}</a> : p.source.startsWith("tim") ? "TİM — Türkiye İhracatçılar Meclisi, 2025" : p.source}
            {". "}
            <Link href={`/${lang}/producers/${p.slug}/remove${k}`} className="underline" data-testid="remove-link">{t.removeLink}</Link>
          </p>
        </div>

        <aside>
          <div className="sticky top-4 border-2 border-brand bg-[#edf6ff] p-5" data-testid="claim-box">
            <h2 className="text-xl font-semibold text-navy">{t.claimTitle}</h2>
            <p className="mt-2 text-sm text-slate-700">{t.claimText}</p>
            <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-slate-700">
              {t.claimPoints.map((x) => <li key={x}>{x}</li>)}
            </ul>
            <Link href={`/${lang}/producers/${p.slug}/claim${k}`} className="mt-4 block bg-brand px-4 py-3 text-center font-semibold text-white hover:bg-[#003eff]" data-testid="claim-cta">{t.claimCta}</Link>
            <p className="mt-2 text-xs text-muted">{t.claimHow.replace("{domain}", p.domain ?? "—")}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
