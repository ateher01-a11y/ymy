import { slugBase } from "@/lib/slug";
import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getFavoriteIds } from "@/lib/cart";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getBrands, getCategories, getHits, getLogisticsOffers, getOpenRfqs, getProducts, getSuppliers } from "@/lib/queries";
import { OfferCard, RfqCard } from "@/components/cards";
import { ProductTile, TileRow, Zagolovok } from "@/components/site/product-tile";
import { Banner, Faq, NameTile } from "@/components/site/blocks";
import { Coverage } from "@/components/site/coverage";
import { unitLabel } from "@/components/site/landed";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/money";
import { VesselMap } from "@/components/site/vessel-map";
import { goodsTree } from "@/lib/goods";
import { itemCounts, itemsFirstPage } from "@/lib/producer-items";
import { ItemCard } from "@/components/site/producer-items";
import { sectionMeta } from "@/lib/seo";

export const generateMetadata = sectionMeta("", (d) => d.seo.home);

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "home");
  const s = dict.site;

  return (
    <div>
      {/* The page's one H1: what the site is, in words people search with. */}
      <h1 className="mb-4 text-[20px] leading-snug text-navy sm:text-[24px]">{dict.seo.home.h1}</h1>
      {copy.intro && <p className="mb-6 max-w-4xl text-[16px] leading-7 text-slate-700">{copy.intro}</p>}
      <RequestForm lang={lang} dict={dict} />
      <Suspense fallback={<div className="mb-8 h-6" />}>
        <Directory lang={lang} dict={dict} />
      </Suspense>
      <Suspense fallback={<div className="h-10" />}>
        <CategoryChips lang={lang} />
      </Suspense>

      <Suspense fallback={<div className="h-[575px]" />}>
        <Tiles lang={lang} dict={dict} />
      </Suspense>

      <section className="mt-20">
        <Zagolovok title={s.popularCategories} href={`/${lang}/catalog`} linkLabel={s.showAll} />
        <Suspense fallback={<div className="h-40" />}>
          <PopularCategories lang={lang} />
        </Suspense>
      </section>

      <Banner title={s.banner.title} text={s.banner.text} cta={s.banner.cta} href={`/${lang}/info/how`} />

      <section>
        <Suspense fallback={null}>
          <NewProducts lang={lang} dict={dict} head={<Zagolovok title={s.mayLike} href={`/${lang}/novelties`} linkLabel={s.showAll} />} />
        </Suspense>
      </section>

      <section className="mb-14">
        <Suspense fallback={null}>
          <ProducerGoods lang={lang} dict={dict} head={<Zagolovok title={dict.producerItems.homeTitle} href={`/${lang}/catalog#producer-goods`} linkLabel={s.showAll} />} />
        </Suspense>
      </section>

      <Banner title={s.banner2.title} text={s.banner2.text} cta={s.banner2.cta} href={`/${lang}/rfq/new`} />

      <section>
        <Suspense fallback={null}>
          <Hits lang={lang} dict={dict} head={<Zagolovok title={s.recommended} href={`/${lang}/hits`} linkLabel={s.showAll} />} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Suspense fallback={null}>
          <Rfqs lang={lang} dict={dict} head={<Zagolovok title={s.auctionTitle} href={`/${lang}/rfq`} linkLabel={s.showAll} />} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Suspense fallback={null}>
          <HotTrips lang={lang} dict={dict} head={<Zagolovok title={s.hotTripsTitle} href={`/${lang}/logistics`} linkLabel={s.showAll} />} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Suspense fallback={null}>
          <Suppliers lang={lang} dict={dict} head={<Zagolovok title={s.suppliersTitle} href={`/${lang}/suppliers`} linkLabel={s.showAll} />} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Suspense fallback={null}>
          <Brands lang={lang} dict={dict} head={<Zagolovok title={s.brandsTitle} href={`/${lang}/brands`} linkLabel={s.showAll} />} />
        </Suspense>
      </section>

      <section className="mt-14">
        <Zagolovok title={s.coverage} />
        <p className="max-w-4xl text-[17px] leading-7 text-slate-700">{s.coverageText}</p>
        <Suspense fallback={<div className="h-32" />}>
          <Coverage lang={lang} dict={dict} />
        </Suspense>
      </section>

      <VesselMap lang={lang} tx={s.fleet} />

      <section className="mt-14">
        <Zagolovok title={s.faqTitle} href={`/${lang}/faq`} linkLabel={s.showAll} />
        <Faq items={s.faqItems} />
      </section>
    </div>
  );
}

/** The first step for a buyer: what, how much and where. Opens the request form filled in; nothing is sent before signing in. */
function RequestForm({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const l = dict.launch;
  const field = "mt-1 w-full border border-blue-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-brand";
  return (
    <section className="mb-4 bg-navy p-5 text-white sm:p-7" data-testid="hero">
      <h2 className="mb-4 text-xl font-semibold sm:text-2xl">{l.heroTitle}</h2>
      <form action={`/${lang}/rfq/new`} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.4fr_auto]">
        <label className="text-sm">{l.product}<input name="title" required maxLength={200} className={field} /></label>
        <label className="text-sm">{l.quantity}<input name="quantity" type="number" min="0" step="any" inputMode="decimal" required className={field} /></label>
        <label className="text-sm">{dict.rfqForm.unit}
          <select name="unit" className={field}>
            {["t", "kg", "pcs", "m3"].map((u) => <option key={u} value={u}>{unitLabel(u, dict)}</option>)}
          </select>
        </label>
        <label className="text-sm">{l.city}<input name="destination" maxLength={120} className={field} /></label>
        <button className="bg-brand px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#003eff]">{l.send}</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link href={`/${lang}/info/how`} className="underline">{dict.site.footer.becomeSupplier}</Link>
        <Link href={`/${lang}/logistics`} className="underline">{l.find}</Link>
      </div>
    </section>
  );
}

/** How many producers the public directory lists: a real number, named for what it is. */
async function Directory({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await connection();
  const n = await db.producer.count({ where: { hidden: false, companyId: null } });
  if (!n) return null;
  return (
    <p className="mb-8 text-sm text-muted" data-testid="directory">
      <Link href={`/${lang}/producers`} className="text-brand hover:underline">{dict.launch.directory}</Link>: {formatNumber(n, lang)} {dict.launch.inDirectory}
    </p>
  );
}

async function CategoryChips({ lang }: { lang: Locale }) {
  const cats = await getCategories();
  return (
    <div className="mb-12 flex flex-wrap gap-2.5">
      {cats.map((c) => (
        <Link key={c.id} href={`/${lang}/catalog/${c.slug}`} className="border border-line bg-[#F3F4F6] px-3 py-2 text-xs text-black transition hover:border-brand hover:bg-brand hover:text-white">
          {t(c.name, lang)}
        </Link>
      ))}
    </div>
  );
}

/** The mosaic of section tiles from the old home page, plus Auction and Logistics. Sections that need goods wait until there are some. */
async function Tiles({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const tl = dict.site.tiles;
  await connection();
  const goods = (await db.product.count({ where: { published: true, company: { blocked: false } }, take: 1 })) > 0;
  const items: [keyof typeof tl, string, string][] = goods
    ? [
        ["promos", `/${lang}/promos`, "md:col-span-8 md:row-span-1"],
        ["novelties", `/${lang}/novelties`, "md:col-span-4 md:row-span-2"],
        ["catalog", `/${lang}/catalog`, "md:col-span-4 md:row-span-2"],
        ["brands", `/${lang}/brands`, "md:col-span-4 md:row-span-1"],
        ["suppliers", `/${lang}/suppliers`, "md:col-span-8 md:row-span-1"],
        ["auction", `/${lang}/rfq`, "md:col-span-6 md:row-span-1"],
        ["logistics", `/${lang}/logistics`, "md:col-span-6 md:row-span-1"],
      ]
    : [
        ["catalog", `/${lang}/catalog`, "md:col-span-6 md:row-span-1"],
        ["suppliers", `/${lang}/suppliers`, "md:col-span-6 md:row-span-1"],
        ["auction", `/${lang}/rfq`, "md:col-span-6 md:row-span-1"],
        ["logistics", `/${lang}/logistics`, "md:col-span-6 md:row-span-1"],
      ];
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:auto-rows-[185px] md:grid-cols-12">
      {items.map(([key, href, span]) => (
        <Link key={key} href={href} className={`group relative flex min-h-[160px] items-center justify-center overflow-hidden border border-black bg-navy px-8 text-center text-white ${span}`}>
          {/* picture behind the lettering: ship hulls, containers, port cranes (public/img/tiles, swap for photos any time) */}
          <span aria-hidden className="absolute inset-0 bg-cover bg-center transition duration-700 group-hover:scale-105" style={{ backgroundImage: `url(/img/tiles/${key}.svg)` }} />
          <span aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(8,21,52,0.15)_0%,rgba(8,21,52,0.55)_100%)] transition group-hover:bg-[linear-gradient(180deg,rgba(8,21,52,0.05)_0%,rgba(8,21,52,0.45)_100%)]" />
          <span className="relative">
            {/* the section name painted like a ship's name on the hull */}
            <span className="block font-hull text-[40px] font-bold uppercase leading-none tracking-[0.1em] [text-shadow:0_2px_0_rgba(0,0,0,0.35),0_0_18px_rgba(0,0,0,0.45)] sm:text-[54px]">{tl[key].name}</span>
            <span className="mt-1 block font-hull text-[11px] font-medium uppercase tracking-[0.45em] text-white/85">YMY.RU</span>
            <span className="mt-3 block px-4 text-[15px] leading-5 text-white/90 sm:px-0 [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">{tl[key].text}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

async function PopularCategories({ lang }: { lang: Locale }) {
  const [cats, items] = await Promise.all([getCategories(), itemCounts()]);
  const count = (c: (typeof cats)[number]) => c._count.products + (items.get(c.slug) ?? 0);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
      {cats.map((c) => (
        <Link key={c.id} href={`/${lang}/catalog/${c.slug}`} className="flex flex-col items-center gap-3 rounded-sm border border-line bg-white px-4 py-6 text-center transition hover:border-brand hover:shadow-md">
          <span className="text-4xl">{c.icon}</span>
          <span className="text-sm font-medium">{t(c.name, lang)}</span>
          {count(c) > 0 && <span className="text-xs text-muted">{formatNumber(count(c), lang)}</span>}
        </Link>
      ))}
    </div>
  );
}

async function NewProducts({ lang, dict, head }: { lang: Locale; dict: Dictionary; head: ReactNode }) {
  const products = await getProducts({ take: 12 });
  if (!products.length) return null;
  const favs = await getFavoriteIds();
  return <>{head}<TileRow>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileRow></>;
}

/** Goods from the producers' own sites, one of each company. */
async function ProducerGoods({ lang, dict, head }: { lang: Locale; dict: Dictionary; head: ReactNode }) {
  const [{ items }, tree] = await Promise.all([itemsFirstPage(lang, undefined, 16, true), goodsTree()]);
  if (!items.length) return null;
  return <>{head}<TileRow>{items.map((i) => <ItemCard key={i.id} i={i} tree={tree} lang={lang} dict={dict} />)}</TileRow></>;
}

async function Hits({ lang, dict, head }: { lang: Locale; dict: Dictionary; head: ReactNode }) {
  const products = await getHits(12);
  if (!products.length) return null;
  const favs = await getFavoriteIds();
  return <>{head}<TileRow>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileRow></>;
}

async function Rfqs({ lang, dict, head }: { lang: Locale; dict: Dictionary; head: ReactNode }) {
  const rfqs = await getOpenRfqs(3);
  if (!rfqs.length) return null;
  return (
    <>
    {head}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rfqs.map((r) => <RfqCard key={r.id} r={r} lang={lang} dict={dict} />)}
    </div>
    </>
  );
}

async function HotTrips({ lang, dict, head }: { lang: Locale; dict: Dictionary; head: ReactNode }) {
  const offers = await getLogisticsOffers({ hotOnly: true, take: 3 });
  if (!offers.length) return null;
  return (
    <>
    {head}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {offers.map((o) => <OfferCard key={o.id} o={o} lang={lang} dict={dict} />)}
    </div>
    </>
  );
}

async function Suppliers({ lang, dict, head }: { lang: Locale; dict: Dictionary; head: ReactNode }) {
  const list = await getSuppliers({ take: 12 });
  if (!list.length) return null;
  return (
    <>
    {head}
    <div className="carousel flex gap-3 overflow-x-auto pb-3">
      {list.map((c) => (
        <NameTile key={c.id} href={`/${lang}/companies/${urlKey(c)}`} name={c.name} logoUrl={c.logoUrl} country={c.country} lang={lang} sub={`${c._count.products} ${dict.site.productsCount}`} />
      ))}
    </div>
    </>
  );
}

async function Brands({ lang, dict, head }: { lang: Locale; dict: Dictionary; head: ReactNode }) {
  const list = (await getBrands()).slice(0, 12);
  if (!list.length) return null;
  return (
    <>
    {head}
    <div className="carousel flex gap-3 overflow-x-auto pb-3">
      {list.map((b) => (
        <NameTile key={b.name} href={`/${lang}/brands/${slugBase(b.name)}`} name={b.name} logoUrl={b.logoUrl} lang={lang} sub={`${b.count} ${dict.site.productsCount}`} />
      ))}
    </div>
    </>
  );
}

