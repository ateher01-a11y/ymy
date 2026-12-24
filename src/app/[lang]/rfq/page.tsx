import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { getRates } from "@/lib/queries";
import { catalogMenu } from "@/lib/goods";
import { countryName } from "@/lib/money";
import { db } from "@/lib/db";
import { defaultLots, getLotCounts, getLotFavoriteIds, getLots, LOT_SORTS, LOT_TABS, type LotSort, type LotTab, type LotTableRow } from "@/lib/lots";
import { LotTable } from "@/components/site/lot-table";
import { sectionMeta } from "@/lib/seo";
import { ListLd, PageLd } from "@/components/site/page-ld";
import { urlKey } from "@/lib/slug";

export const generateMetadata = sectionMeta("/rfq", (d) => d.seo.rfq);

type SP = PageProps<"/[lang]/rfq">["searchParams"];

export default async function AuctionPage({ params, searchParams }: PageProps<"/[lang]/rfq">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "rfq");
  // The auction without filters or a visitor is prerendered from cached reads; the visitor's own view streams in over it.
  return (
    <div>
      <PageLd lang={lang} dict={dict} path="/rfq" name={dict.lots.title} description={dict.lots.subtitle} type="CollectionPage" />
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {dict.lots.title}
      </nav>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] leading-tight text-black sm:text-[36px]">{copy.h1 ?? dict.lots.title}</h1>
          <p className="mt-2 max-w-3xl text-sm text-muted">{copy.intro ?? dict.lots.subtitle}</p>
        </div>
        <Link href={`/${lang}/rfq/new`} className="bg-brand px-8 py-3 text-white hover:bg-[#003eff]">+ {dict.lots.newLot}</Link>
      </div>

      <Suspense fallback={<Auction lang={lang} dict={dict} sp={{}} />}>
        <Visitor lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Visitor({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: SP }) {
  return <Auction lang={lang} dict={dict} sp={await searchParams} live />;
}

const field = "mt-1 w-full border border-blue-300 bg-[#EDEFF4] px-3 py-2 text-sm outline-none focus:border-brand";
const chip = (on: boolean) => `border px-3 py-2 text-xs ${on ? "border-brand bg-brand text-white" : "border-line bg-[#F3F4F6] text-black hover:border-brand hover:bg-brand hover:text-white"}`;

/**
 * Auction of the old ymy.ru: tabs (hot, mine, favorites, one-off, archive), sections, filters and the sortable lot table.
 * `live`: the visitor's view (fresh reads, their lots and favourites); without it, the cached default view, which
 * alone carries the list markup.
 */
async function Auction({ lang, dict, sp, live = false }: { lang: Locale; dict: Dictionary; sp: Awaited<SP>; live?: boolean }) {
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const num = (v: unknown) => (typeof v === "string" && v && Number.isFinite(Number(v)) ? Number(v) : undefined);
  const tab = (LOT_TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as LotTab) : "all";
  const sort = (LOT_SORTS as readonly string[]).includes(String(sp.sort)) ? (sp.sort as LotSort) : undefined;
  const dir = sp.dir === "desc" ? "desc" : "asc";
  const cat = str(sp.cat), q = str(sp.q), country = str(sp.country), priceMin = num(sp.priceMin), priceMax = num(sp.priceMax);
  const [{ lots, counts, favs, countries }, categories] = await Promise.all([live ? visitorLots() : defaultView(), catalogMenu(lang)]);
  async function visitorLots() {
    const rates = await getRates();
    const [lots, counts, favs, countries] = await Promise.all([
      getLots({ tab, categorySlug: cat, q, country, priceMin, priceMax, sort, dir }, rates),
      getLotCounts(),
      getLotFavoriteIds(),
      db.rfq.findMany({ where: { status: "OPEN" }, distinct: ["destCountry"], select: { destCountry: true } }),
    ]);
    return { lots: lots as LotTableRow[], counts, favs, countries: countries.map((c) => c.destCountry) };
  }
  async function defaultView() {
    const { lots, countries } = await defaultLots(lang);
    return { lots, countries, counts: { mine: 0, fav: 0 }, favs: new Set<string>() };
  }
  const l = dict.lots;
  const query: Record<string, string> = Object.fromEntries(
    Object.entries({ tab: tab === "all" ? undefined : tab, cat, q, country, priceMin: str(sp.priceMin), priceMax: str(sp.priceMax) }).filter(([, v]) => v) as [string, string][],
  );
  const path = `/${lang}/rfq`;
  const href = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ ...query, ...over }).filter(([, v]) => v) as [string, string][]);
    const s = p.toString();
    return s ? `${path}?${s}` : path;
  };
  const back = href({ sort, dir: sort ? dir : undefined });
  const tabLabel = (x: LotTab) => (x === "mine" ? `${l.tabs.mine} (${counts.mine})` : x === "fav" ? `${l.tabs.fav} (${counts.fav})` : l.tabs[x]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2" data-testid="lot-tabs">
        {LOT_TABS.map((x) => (
          <Link key={x} href={href({ tab: x === "all" ? undefined : x })} className={`flex items-center gap-1.5 border px-4 py-2.5 text-sm ${tab === x ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy"}`}>
            {x === "hot" && <img src="/img/fire.png" alt="" className="h-4 w-4" />}
            {tabLabel(x)}
          </Link>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap gap-2.5">
        <Link href={href({ cat: undefined })} className={chip(!cat)}>{l.all}</Link>
        {categories.map((c) => <Link key={c.slug} href={href({ cat: c.slug })} className={chip(cat === c.slug)}>{c.name}</Link>)}
      </div>

      <form action={path} className="mb-8 grid gap-4 border border-line bg-tile-light/50 p-5 md:grid-cols-6" data-testid="lot-filters">
        {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
        {cat && <input type="hidden" name="cat" value={cat} />}
        <label className="text-sm font-medium md:col-span-2">{l.search}<input name="q" defaultValue={q} className={field} /></label>
        <label className="text-sm font-medium md:col-span-2">{l.country}
          <select name="country" defaultValue={country ?? ""} className={field}>
            <option value="">{l.all}</option>
            {[...countries].sort().map((c) => <option key={c} value={c}>{countryName(c, lang)}</option>)}
          </select>
        </label>
        <div className="text-sm font-medium md:col-span-2">{l.price}
          <div className="flex gap-2">
            <input name="priceMin" type="number" min="0" step="any" defaultValue={str(sp.priceMin)} placeholder={l.from} className={field} />
            <input name="priceMax" type="number" min="0" step="any" defaultValue={str(sp.priceMax)} placeholder={l.to} className={field} />
          </div>
        </div>
        <div className="flex items-center gap-4 md:col-span-6">
          <button className="bg-brand px-8 py-2.5 text-white hover:bg-[#003eff]">{l.apply}</button>
          {(q || country || priceMin != null || priceMax != null) && <Link href={href({ q: undefined, country: undefined, priceMin: undefined, priceMax: undefined })} className="text-sm text-muted hover:text-ymyred">{l.reset}</Link>}
        </div>
      </form>

      {!live && <ListLd lang={lang} name={l.title} items={lots.map(({ r }) => ({ path: `/rfq/${urlKey(r)}`, name: r.title }))} />}
      <LotTable lots={lots} lang={lang} dict={dict} favs={favs} path={path} query={query} sort={sort} dir={dir} back={back} />
    </div>
  );
}
