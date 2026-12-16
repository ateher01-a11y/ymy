import Link from "next/link";
import { Suspense } from "react";
import { getFavoriteIds } from "@/lib/cart";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getBrands, getCategories, getCoverage, getHits, getLogisticsOffers, getOpenRfqs, getProducts, getSuppliers } from "@/lib/queries";
import { OfferCard, RfqCard } from "@/components/cards";
import { ProductTile, TileRow, Zagolovok } from "@/components/site/product-tile";
import { Banner, Faq, NameTile, flag } from "@/components/site/blocks";
import { countryName } from "@/lib/money";

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const s = dict.site;

  return (
    <div>
      <Suspense fallback={<div className="h-10" />}>
        <CategoryChips lang={lang} />
      </Suspense>

      <Tiles lang={lang} dict={dict} />

      <section className="mt-20">
        <Zagolovok title={s.popularCategories} href={`/${lang}/catalog`} linkLabel={s.showAll} />
        <Suspense fallback={<div className="h-40" />}>
          <PopularCategories lang={lang} />
        </Suspense>
      </section>

      <Banner title={s.banner.title} text={s.banner.text} cta={s.banner.cta} href={`/${lang}/info/how`} />

      <section>
        <Zagolovok title={s.mayLike} href={`/${lang}/novelties`} linkLabel={s.showAll} />
        <Suspense fallback={<div className="h-80" />}>
          <NewProducts lang={lang} dict={dict} />
        </Suspense>
      </section>

      <Banner title={s.banner2.title} text={s.banner2.text} cta={s.banner2.cta} href={`/${lang}/rfq/new`} />

      <section>
        <Zagolovok title={s.recommended} href={`/${lang}/hits`} linkLabel={s.showAll} />
        <Suspense fallback={<div className="h-80" />}>
          <Hits lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Zagolovok title={s.auctionTitle} href={`/${lang}/rfq`} linkLabel={s.showAll} />
        <Suspense fallback={<div className="h-40" />}>
          <Rfqs lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Zagolovok title={s.hotTripsTitle} href={`/${lang}/logistics`} linkLabel={s.showAll} />
        <Suspense fallback={<div className="h-40" />}>
          <HotTrips lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Zagolovok title={s.suppliersTitle} href={`/${lang}/suppliers`} linkLabel={s.showAll} />
        <Suspense fallback={<div className="h-28" />}>
          <Suppliers lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Zagolovok title={s.brandsTitle} href={`/${lang}/brands`} linkLabel={s.showAll} />
        <Suspense fallback={<div className="h-28" />}>
          <Brands lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Zagolovok title={s.coverage} />
        <p className="max-w-4xl text-[17px] leading-7 text-slate-700">{s.coverageText}</p>
        <Suspense fallback={<div className="h-32" />}>
          <Coverage lang={lang} dict={dict} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Zagolovok title={s.faqTitle} href={`/${lang}/faq`} linkLabel={s.showAll} />
        <Faq items={s.faqItems} />
      </section>
    </div>
  );
}

async function CategoryChips({ lang }: { lang: Locale }) {
  const cats = await getCategories();
  return (
    <div className="mb-12 flex flex-wrap gap-2.5">
      {cats.map((c) => (
        <Link key={c.id} href={`/${lang}/catalog?category=${c.slug}`} className="border border-line bg-[#F3F4F6] px-3 py-2 text-xs text-black transition hover:border-sky hover:bg-sky hover:text-white">
          {t(c.name, lang)}
        </Link>
      ))}
    </div>
  );
}

/** The mosaic of section tiles from the old home page, plus Auction and Logistics. */
function Tiles({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const tl = dict.site.tiles;
  const items: [keyof typeof tl, string, string][] = [
    ["promos", `/${lang}/promos`, "md:col-span-8 md:row-span-1"],
    ["novelties", `/${lang}/novelties`, "md:col-span-4 md:row-span-2"],
    ["catalog", `/${lang}/catalog`, "md:col-span-4 md:row-span-2"],
    ["brands", `/${lang}/brands`, "md:col-span-4 md:row-span-1"],
    ["suppliers", `/${lang}/suppliers`, "md:col-span-8 md:row-span-1"],
    ["auction", `/${lang}/rfq`, "md:col-span-6 md:row-span-1"],
    ["logistics", `/${lang}/logistics`, "md:col-span-6 md:row-span-1"],
  ];
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:auto-rows-[185px] md:grid-cols-12">
      {items.map(([key, href, span]) => (
        <Link key={key} href={href} className={`flex min-h-[160px] items-center justify-center border border-black bg-tile px-10 text-center text-[18px] leading-6 text-navy transition duration-300 hover:bg-tile-light ${span}`}>
          <span>
            <span className="block text-[30px] font-bold leading-[60px] sm:text-[36px] sm:leading-[73px]">{tl[key].name}</span>
            {tl[key].text}
          </span>
        </Link>
      ))}
    </div>
  );
}

async function PopularCategories({ lang }: { lang: Locale }) {
  const cats = await getCategories();
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
      {cats.map((c) => (
        <Link key={c.id} href={`/${lang}/catalog?category=${c.slug}`} className="flex flex-col items-center gap-3 rounded-sm border border-line bg-white px-4 py-6 text-center transition hover:border-brand hover:shadow-md">
          <span className="text-4xl">{c.icon}</span>
          <span className="text-sm font-medium">{t(c.name, lang)}</span>
          <span className="text-xs text-muted">{c._count.products}</span>
        </Link>
      ))}
    </div>
  );
}

async function NewProducts({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const products = await getProducts({ take: 12 });
  const favs = await getFavoriteIds();
  return <TileRow>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileRow>;
}

async function Hits({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const products = await getHits(12);
  const favs = await getFavoriteIds();
  return <TileRow>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileRow>;
}

async function Rfqs({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const rfqs = await getOpenRfqs(3);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rfqs.map((r) => <RfqCard key={r.id} r={r} lang={lang} dict={dict} />)}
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

async function Suppliers({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const list = await getSuppliers({ take: 12 });
  return (
    <div className="carousel flex gap-3 overflow-x-auto pb-3">
      {list.map((c) => (
        <NameTile key={c.id} href={`/${lang}/companies/${c.id}`} name={c.name} logoUrl={c.logoUrl} country={c.country} lang={lang} sub={`${c._count.products} ${dict.site.productsCount}`} />
      ))}
    </div>
  );
}

async function Brands({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const list = (await getBrands()).slice(0, 12);
  return (
    <div className="carousel flex gap-3 overflow-x-auto pb-3">
      {list.map((b) => (
        <NameTile key={b.name} href={`/${lang}/brands/${encodeURIComponent(b.name)}`} name={b.name} logoUrl={b.logoUrl} lang={lang} sub={`${b.count} ${dict.site.productsCount}`} />
      ))}
    </div>
  );
}

async function Coverage({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const cov = await getCoverage();
  const st = dict.site.coverageStats;
  return (
    <div className="mt-6 border border-line bg-tile-light p-6">
      <dl className="mb-5 flex flex-wrap gap-10">
        {([[cov.countries.length, st.countries], [cov.routes, st.routes], [cov.companies, st.companies]] as const).map(([n, label]) => (
          <div key={label}>
            <dt className="text-[32px] font-bold text-brand">{n}</dt>
            <dd className="text-sm text-muted">{label}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        {cov.countries.map((c) => (
          <span key={c} className="border border-line bg-white px-2.5 py-1 text-sm">{flag(c)} {countryName(c, lang)}</span>
        ))}
      </div>
    </div>
  );
}
