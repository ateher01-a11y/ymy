import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getCategories, getLogisticsOffers, getOpenRfqs, getProducts, getStats } from "@/lib/queries";
import { GridSkeleton, OfferCard, ProductCard, RfqCard, SectionHeader } from "@/components/cards";

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <div className="space-y-12">
      <section className="rounded-2xl bg-gradient-to-br from-blue-800 to-blue-600 px-8 py-12 text-white">
        <h1 className="max-w-3xl text-3xl font-bold leading-tight sm:text-4xl">{dict.home.title}</h1>
        <p className="mt-4 max-w-2xl text-blue-100">{dict.home.subtitle}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={`/${lang}/rfq`} className="rounded-lg bg-white px-4 py-2.5 font-semibold text-blue-800">{dict.home.ctaRfq}</Link>
          <Link href={`/${lang}/catalog`} className="rounded-lg border border-white/60 px-4 py-2.5 font-semibold">{dict.home.ctaSupplier}</Link>
        </div>
        <Suspense fallback={<div className="mt-8 h-12" />}>
          <Stats dict={dict} lang={lang} />
        </Suspense>
      </section>

      <section>
        <SectionHeader title={dict.home.categories} />
        <Suspense fallback={<GridSkeleton />}>
          <Categories lang={lang} />
        </Suspense>
      </section>

      <section>
        <SectionHeader title={dict.home.hotTrips} hint={dict.home.hotTripsHint} href={`/${lang}/logistics`} linkLabel={dict.home.seeAll} />
        <Suspense fallback={<GridSkeleton />}>
          <HotTrips lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section>
        <SectionHeader title={dict.home.openRfqs} href={`/${lang}/rfq`} linkLabel={dict.home.seeAll} />
        <Suspense fallback={<GridSkeleton />}>
          <Rfqs lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section>
        <SectionHeader title={dict.home.featured} href={`/${lang}/catalog`} linkLabel={dict.home.seeAll} />
        <Suspense fallback={<GridSkeleton />}>
          <Featured lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section>
        <SectionHeader title={dict.home.how} />
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {dict.home.steps.map((s, i) => (
            <li key={s.title} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-sm font-bold text-blue-700">{i + 1}</div>
              <div className="mt-1 font-semibold">{s.title}</div>
              <p className="mt-1 text-sm text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

async function Stats({ dict, lang }: { dict: Dictionary; lang: Locale }) {
  const s = await getStats();
  const items = [
    [s.products, dict.home.stats.products],
    [s.companies, dict.home.stats.companies],
    [s.routes, dict.home.stats.routes],
  ] as const;
  return (
    <dl className="mt-8 flex flex-wrap gap-8">
      {items.map(([n, label]) => (
        <div key={label}>
          <dt className="text-2xl font-bold">{n.toLocaleString(lang)}</dt>
          <dd className="text-sm text-blue-100">{label}</dd>
        </div>
      ))}
    </dl>
  );
}

async function Categories({ lang }: { lang: Locale }) {
  const cats = await getCategories();
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cats.map((c) => (
        <Link key={c.id} href={`/${lang}/catalog?category=${c.slug}`} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 hover:border-blue-400">
          <span className="text-2xl">{c.icon}</span>
          <span>
            <span className="block text-sm font-medium">{t(c.name, lang)}</span>
            <span className="text-xs text-slate-500">{c._count.products}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

async function HotTrips({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const offers = await getLogisticsOffers({ hotOnly: true, take: 3 });
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {offers.map((o) => <OfferCard key={o.id} o={o} lang={lang} dict={dict} />)}
    </div>
  );
}

async function Rfqs({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const rfqs = await getOpenRfqs(3);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rfqs.map((r) => <RfqCard key={r.id} r={r} lang={lang} dict={dict} />)}
    </div>
  );
}

async function Featured({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const products = await getProducts({ take: 6 });
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((p) => <ProductCard key={p.id} p={p} lang={lang} dict={dict} />)}
    </div>
  );
}
