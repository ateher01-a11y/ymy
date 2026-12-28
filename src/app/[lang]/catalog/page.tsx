import Link from "next/link";
import { saveSearch } from "@/app/actions/alerts";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, t, type Dictionary, type Locale } from "@/lib/i18n";
import { catalogFilterLists, catalogFirstPage, getHits, getOriginCountries, getProducts, getSuppliers } from "@/lib/queries";
import { defaultFx, getFx } from "@/lib/fx-server";
import { inDisplay } from "@/lib/fx";
import { countryName } from "@/lib/money";
import { getFavoriteIds } from "@/lib/cart";
import { applyPromo, tierFor } from "@/lib/pricing";
import { ProductTile, TileGrid } from "@/components/site/product-tile";
import { CatalogLd } from "@/components/site/page-ld";
import { EmptyNote } from "@/components/site/blocks";
import { costContext, productSheet } from "@/lib/landed-cost-server";
import { CalcTable, CityOptions, QtyFields, unitLabel } from "@/components/site/landed";
import { deliveryContext, estimateDelivery } from "@/lib/delivery";
import { lotFor, parseWant, wantQuery } from "@/lib/lot";
import { getTariffData } from "@/lib/duties-server";
import { dutyFor, territoryOf } from "@/lib/duties";
import { BENCH, benchmarkFor, compareWorld, type Verdict } from "@/lib/commodities";
import { getWorldStats } from "@/lib/commodities-server";
import { benchName } from "@/components/site/world-price";
import { cityName } from "@/lib/geo";
import { listMeta } from "@/lib/seo";
import { categoryChildren, findGoods, goodsTree, productCounts } from "@/lib/goods";
import { ItemsSection, SearchNote } from "@/components/site/producer-items";
import { ITEMS_PER_PAGE, findItems, itemCountries, itemCounts, itemsFirstPage } from "@/lib/producer-items";
import { planCategories, searchPlan } from "@/lib/search";
import { GoodsCard, GoodsChips, GoodsInside, GoodsPath, GoodsSections } from "@/components/site/goods-tree";

export const generateMetadata = listMeta("/catalog", (d) => d.seo.catalog);

type SP = PageProps<"/[lang]/catalog">["searchParams"];

export default async function CatalogPage({ params, searchParams }: PageProps<"/[lang]/catalog">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <Suspense fallback={<CatalogDefault lang={lang} dict={dict} />}>
        <Catalog lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const PER_PAGE = 48;

/**
 * The catalog as it is without filters (first page, the language's currency, no delivery city or favourites),
 * from cached reads. Prerendered as the fallback of the visitor's own view, so the heading, the sections and the
 * first products are in <main> of the first HTML response; the visitor's view replaces it as it streams in.
 */
export async function CatalogDefault({ lang, dict, category }: { lang: Locale; dict: Dictionary; category?: string }) {
  return <CatalogView lang={lang} dict={dict} sp={{}} category={category} live={false} />;
}

/** Catalog of the old site: category tags, filter bar (name, supplier, price, promo / hits / new), product tiles. */
export async function Catalog({ lang, dict, searchParams, category }: { lang: Locale; dict: Dictionary; searchParams: SP; category?: string }) {
  return <CatalogView lang={lang} dict={dict} sp={await searchParams} category={category} live />;
}
const field = "mt-1 w-full border border-blue-300 bg-[#EDEFF4] px-3 py-2 text-sm outline-none focus:border-brand";

async function CatalogView({ lang, dict, sp, category, live }: { lang: Locale; dict: Dictionary; sp: Awaited<SP>; category?: string; live: boolean }) {
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const num = (v: unknown) => (typeof v === "string" && v && Number.isFinite(Number(v)) ? Number(v) : undefined);
  // A category has its own URL (/catalog/metals); ?category= only from old links and forms (proxy redirects those).
  const active = category ?? str(sp.category);
  const q = str(sp.q);
  const hs = str(sp.hs)?.replace(/\D/g, "") || undefined;
  const origin = str(sp.origin);
  const incoterm = str(sp.incoterm);
  const supplier = str(sp.supplier);
  const priceMin = num(sp.priceMin);
  const priceMax = num(sp.priceMax);
  const promo = sp.promo === "1";
  const hits = sp.hits === "1";
  const fresh = sp.new === "1";
  const sort = str(sp.sort) ?? "new";
  const toParam = str(sp.to);
  const page = Math.max(1, Math.floor(num(sp.page) ?? 1));
  const maxDays = num(sp.days);
  const calc = sp.calc === "1";
  const want = parseWant(sp.qty, sp.qu);
  const world = (["below", "level", "above"] as const).find((v) => v === sp.world);
  const bench = BENCH.get(str(sp.bench) ?? "");
  const fx = live ? await getFx(lang) : await defaultFx(lang);
  // Prices of different currencies compare in the buyer's currency, conversion and transfer costs included.
  const buyer = (v: number, cur: string) => inDisplay(v, cur, fx).value;
  // The default view reads only the first page; the visitor's view reads every match (filters, sorting, pages).
  const first = live ? null : await catalogFirstPage(active, PER_PAGE);
  const [tree, offers, itemsBy, itemFrom, found, lists, favs, hitList] = await Promise.all([
    goodsTree(),
    productCounts(),
    itemCounts(),
    itemCountries(),
    first ? first.products : getProducts({ categorySlug: active, q, hs, origin, incoterm, companyId: supplier, promo, newDays: fresh ? 30 : undefined }),
    live ? Promise.all([getOriginCountries(), getSuppliers()]).then(([origins, suppliers]) => ({ origins, suppliers })) : catalogFilterLists(),
    live ? getFavoriteIds() : new Set<string>(),
    hits ? getHits(1000) : Promise.resolve([]),
  ]);
  const { suppliers } = lists;
  const origins = [...new Set([...lists.origins, ...itemFrom])].sort((a, b) => countryName(a, lang).localeCompare(countryName(b, lang), lang));
  // What the tree shows beside a category: sellers' offers and goods from the producers' own sites together.
  const counts = new Map(tree.all.map((x) => [x.slug, (offers.get(x.slug) ?? 0) + (itemsBy.get(x.slug) ?? 0)] as const));
  const now = first?.at;
  // The price the buyer would really pay per unit: the tier of the wanted quantity, or of the minimum order when none is given.
  const priceAt = new Map(found.map((p) => [p.id, lotFor(p, want ?? { qty: Number(p.moq) || 1, unit: "auto" }, now)?.unitPrice ?? Math.min(...p.priceTiers.map((x) => applyPromo(Number(x.price), p, now)))] as const));
  const bestPrice = (p: (typeof found)[number]) => priceAt.get(p.id)!;
  const hitIds = new Set(hitList.slice(0, 20).map((h) => h.id));
  let products = found.filter((p) => (!hits || hitIds.has(p.id)) && (priceMin == null || buyer(bestPrice(p), p.currency) >= priceMin) && (priceMax == null || buyer(bestPrice(p), p.currency) <= priceMax));
  // World benchmark price (exchange-traded goods): filter by "below / at / above the world price" and by commodity.
  const { stats: worldStats } = live ? await getWorldStats() : { stats: new Map() };
  const vsWorld = new Map(products.map((p) => [p.id, compareWorld(p, bestPrice(p), worldStats, fx.rates)] as const));
  if (bench) products = products.filter((p) => benchmarkFor(p.hsCode, p.name)?.code === bench.code);
  if (world) products = products.filter((p) => vsWorld.get(p.id)?.verdict === (world as Verdict));
  // The buyer's quantity: every product is priced for that lot (tier price, minimum order, supply time); products
  // whose unit can't be converted (tonnes of goods sold by the piece without a weight) are left out and counted.
  const lots = new Map(want ? products.map((p) => [p.id, lotFor(p, want)] as const) : []);
  const notConvertible = want ? products.filter((p) => !lots.get(p.id)).length : 0;
  if (want) products = products.filter((p) => lots.get(p.id));
  // Delivery to the chosen city: the filter's city, otherwise the buyer's saved region — for the buyer's lot when given.
  const ctx = live ? await deliveryContext(toParam ?? null) : null;
  const est = new Map(ctx ? products.map((p) => [p.id, estimateDelivery(p, ctx.to, ctx.rates, ctx.offers, ctx.card, lots.get(p.id)?.qty)] as const) : []);
  // Import duty into the delivery country (VAT apart: usually recoverable for businesses).
  const tariff = ctx ? await getTariffData(territoryOf(ctx.to.country), products.map((p) => p.hsCode)) : null;
  const duties = new Map(ctx ? products.map((p) => [p.id, dutyFor(ctx.to.country, p.originCountry, p.hsCode, tariff)] as const) : []);
  // Full cost of each product's lot (the buyer's quantity or the minimum order) on its price's Incoterms rule.
  const cc = ctx ? await costContext() : null;
  const sheets = new Map(ctx && cc ? products.flatMap((p) => {
    const e = est.get(p.id);
    if (!e) return [];
    const l = lots.get(p.id);
    const tier = tierFor(p.priceTiers, e.lot.qty);
    return [[p.id, productSheet(p, { goods: l ? l.goods : bestPrice(p) * e.lot.qty, incoterm: l?.incoterm ?? tier?.incoterm ?? "EXW", e, duty: duties.get(p.id) ?? null, rates: ctx.rates, cc, supply: l?.supply })] as const];
  }) : []);
  if (ctx && maxDays != null) products = products.filter((p) => (est.get(p.id)?.days ?? Infinity) <= maxDays);
  const landed = (p: (typeof found)[number]) => {
    const sh = sheets.get(p.id);
    const e = est.get(p.id);
    if (!sh || !e) return Infinity;
    const v = lots.get(p.id) ? sh.total : sh.total / e.lot.qty; // a lot: the whole lot with every cost; else per unit
    return buyer(v, p.currency);
  };
  const goods = (p: (typeof found)[number]) => buyer(lots.get(p.id)?.goods ?? bestPrice(p), p.currency);
  if (sort === "landed") products = [...products].sort((a, b) => landed(a) - landed(b));
  if (sort === "fast") products = [...products].sort((a, b) => (est.get(a.id)?.days ?? Infinity) - (est.get(b.id)?.days ?? Infinity));
  if (sort === "cheap") products = [...products].sort((a, b) => goods(a) - goods(b));
  if (sort === "expensive") products = [...products].sort((a, b) => goods(b) - goods(a));
  if (sort === "world") products = [...products].sort((a, b) => (vsWorld.get(a.id)?.diffPct ?? Infinity) - (vsWorld.get(b.id)?.diffPct ?? Infinity));
  const query = wantQuery(want);
  const total = first ? first.total : products.length;
  const c = dict.catalog;
  const f = dict.catalogPage;
  const copy = await pageCopy(lang, "catalog");
  const path = tree.path(active);
  const cat = path.at(-1);
  const inside = cat ? categoryChildren(tree, cat.slug) : [];
  const leaf = !!cat?.hsCodes.length;
  // Search also looks through the tree: "каучук" leads to the kinds of rubber even while nobody sells them yet.
  const plan = q && live ? await searchPlan(q) : null;
  const matches = plan ? planCategories(tree, plan) : hs ? findGoods(tree, hs) : [];
  const filtered = !!(want || world || bench || hs || toParam || maxDays != null || q || origin || incoterm || supplier || priceMin != null || priceMax != null || promo || hits || fresh);

  // Goods read from producers' own sites: beside the offers, for the filters that make sense without a seller's terms.
  const itemsPage = Math.max(1, Math.min(5000, Math.floor(num(sp.mp) ?? 1)));
  const termsFit = !(world || bench || incoterm || supplier || promo || hits || fresh || maxDays != null);
  // A search that found no offers still shows goods, even with filters only offers can meet.
  const itemsFit = page === 1 && (termsFit || (!!q && total === 0));
  const read = !itemsFit || (hs && !q) ? { total: 0, items: [], match: "exact" as const }
    : live ? await findItems({ lang, category: active, q, origin, priceMin, priceMax, currency: fx.display, rates: fx.rates, sort: sort === "cheap" || sort === "expensive" ? sort : undefined, page: itemsPage })
    : { ...(await itemsFirstPage(lang, active)), match: "exact" as const };
  const match = total > 0 ? "exact" : read.match === "exact" && !termsFit && read.total > 0 ? "wider" : read.match;
  // Goods that are only close to the request are shown when no seller has the asked ones.
  const goodsOf = total > 0 && read.match !== "exact" ? { total: 0, items: [] } : read;
  const itemsHref = (n: number) => {
    const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && v && k !== "mp" ? [[k, v]] : [])));
    if (n > 1) qs.set("mp", String(n));
    return `/${lang}/catalog${active ? `/${active}` : ""}${qs.size ? `?${qs}` : ""}#producer-goods`;
  };

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / <Link href={`/${lang}/catalog`} className="hover:underline">{c.title}</Link>{cat && <> / <GoodsPath lang={lang} path={path} /></>}
      </nav>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[30px] leading-tight text-black sm:text-[36px]">{cat ? t(cat.name, lang) : copy.h1 ?? c.title}</h1>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link href={`/${lang}/compare`} className="text-brand hover:underline">⚖ {dict.bx.compare.title}</Link>
          <Link href={`/${lang}/cart/quick`} className="text-brand hover:underline">{dict.bx.quick.link}</Link>
          {(active || filtered) && (
            <form action={saveSearch} className="flex items-center gap-2" data-testid="save-search">
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="query" value={new URLSearchParams(Object.entries({ ...sp, ...(active ? { category: active } : {}) }).filter(([k, v]) => typeof v === "string" && v && !["page", "sort"].includes(k)) as [string, string][]).toString()} />
              <button className="border border-brand px-3 py-1.5 text-brand hover:bg-brand hover:text-white">🔔 {dict.bx.alerts.saveSearch}</button>
            </form>
          )}
        </div>
      </div>
      {!cat && !filtered && page === 1 && copy.intro && <p className="-mt-2 mb-8 max-w-3xl text-[17px] leading-7 text-slate-700">{copy.intro}</p>}
      {q && live && <SearchNote lang={lang} dict={dict} q={q} fixed={plan?.fixed} match={match} />}
      {matches.length > 0 && (
        <section className="mb-8 border border-line bg-tile-light/50 p-5" data-testid="goods-matches">
          <h2 className="mb-3 font-medium">{dict.goods.matches}</h2>
          <GoodsChips lang={lang} list={matches} counts={counts} />
        </section>
      )}
      {!filtered && page === 1 && (!cat ? <GoodsSections lang={lang} dict={dict} tree={tree} counts={counts} />
        : leaf ? <GoodsCard lang={lang} dict={dict} tree={tree} counts={counts} offers={offers.get(cat.slug) ?? 0} slug={cat.slug} />
        : <GoodsInside lang={lang} dict={dict} tree={tree} counts={counts} slug={cat.slug} />)}
      {(filtered || page > 1) && !leaf && !matches.length && <div className="mb-8"><GoodsChips lang={lang} list={cat ? inside : tree.sections} counts={counts} /></div>}

      <form action={`/${lang}/catalog${active ? `/${active}` : ""}`} className="mb-8 grid gap-4 border border-line bg-tile-light/50 p-5 md:grid-cols-6" data-testid="catalog-filters">
        {hs && <input type="hidden" name="hs" value={hs} />}
        {bench && <input type="hidden" name="bench" value={bench.code} />}
        <label className="text-sm font-medium md:col-span-2">{f.searchName}<input name="q" defaultValue={q} placeholder={c.search} className={field} /></label>
        <div className="text-sm font-medium md:col-span-2" data-testid="filter-qty">{dict.lot.qty}
          <QtyFields want={want} dict={dict} className="mt-1 w-full [&>input]:flex-1 [&>input]:py-2 [&>select]:py-2" />
          <p className="mt-1 text-xs font-normal text-muted">{dict.lot.hint}</p>
        </div>
        <label className="text-sm font-medium">{f.supplier}
          <select name="supplier" defaultValue={supplier ?? ""} className={field}>
            <option value="">{f.all}</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <div className="text-sm font-medium">{f.price}, {fx.display}
          <div className="flex gap-2">
            <input name="priceMin" type="number" min={0} step="any" defaultValue={priceMin} placeholder={f.from} className={field} />
            <input name="priceMax" type="number" min={0} step="any" defaultValue={priceMax} placeholder={f.to} className={field} />
          </div>
        </div>
        <label className="text-sm font-medium">{c.anyOrigin}
          <select name="origin" defaultValue={origin ?? ""} className={field}>
            <option value="">{f.all}</option>
            {origins.map((o) => <option key={o} value={o}>{countryName(o, lang)}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Incoterms
          <select name="incoterm" defaultValue={incoterm ?? ""} className={field}>
            <option value="">{f.all}</option>
            {["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"].map((i) => <option key={i}>{i}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium md:col-span-2">{f.deliverTo}
          <select name="to" defaultValue={ctx?.to.id ?? ""} className={field} data-testid="filter-to">
            <option value="">{f.noDelivery}</option>
            <CityOptions lang={lang} selected={ctx?.to} />
          </select>
        </label>
        <label className="text-sm font-medium">{dict.world.filter}
          <select name="world" defaultValue={world ?? ""} className={field} data-testid="filter-world">
            <option value="">{dict.world.filterAny}</option>
            <option value="below">{dict.world.optBelow}</option>
            <option value="level">{dict.world.optLevel}</option>
            <option value="above">{dict.world.optAbove}</option>
          </select>
        </label>
        <label className="text-sm font-medium">{f.maxDays}
          <input name="days" type="number" min={1} defaultValue={maxDays} placeholder="—" className={field} />
        </label>
        <p className="self-end pb-2 text-xs text-muted md:col-span-2">{f.deliveryHint}</p>
        <div className="flex flex-wrap items-center gap-5 text-sm md:col-span-4">
          {([["promo", promo, f.promo], ["hits", hits, f.hits], ["new", fresh, f.fresh]] as const).map(([name, on, label]) => (
            <label key={name} className="flex items-center gap-2"><input type="checkbox" name={name} value="1" defaultChecked={on} className="h-4 w-4 accent-[#364F9D]" /> {label}</label>
          ))}
          {ctx && <label className="flex items-center gap-2"><input type="checkbox" name="calc" value="1" defaultChecked={calc} className="h-4 w-4 accent-[#364F9D]" data-testid="calc-toggle" /> {dict.site.landed.calc.show}</label>}
          <label className="flex min-w-0 max-w-full items-center gap-2">{f.sort}
            <select name="sort" defaultValue={sort} className="border border-blue-300 bg-white px-2 py-1.5">
              <option value="new">{f.sortNew}</option>
              <option value="cheap">{f.sortCheap}</option>
              <option value="expensive">{f.sortExpensive}</option>
              {ctx && <option value="landed">{want ? dict.lot.sortTotal : f.sortLanded}</option>}
              {ctx && <option value="fast">{f.sortFast}</option>}
              <option value="world">{dict.world.sortWorld}</option>
            </select>
          </label>
        </div>
        <div className="flex items-center justify-end gap-3 md:col-span-2">
          {filtered && <Link href={`/${lang}/catalog${active ? `/${active}` : ""}`} className="text-sm text-muted hover:underline">{c.reset}</Link>}
          <button className="bg-brand px-8 py-2.5 text-white hover:bg-[#003eff]">{c.apply}</button>
        </div>
      </form>

      {bench && <p className="mb-2 text-sm" data-testid="bench-filter">{dict.world.benchFilter.replace("{name}", benchName(bench, lang))} · <Link href={`/${lang}/exchanges`} className="text-brand hover:underline">{dict.world.all}</Link></p>}
      {(total > 0 || goodsOf.total === 0) && <p className="mb-4 text-sm text-muted">{c.found}: {total}</p>}
      {notConvertible > 0 && want && <p className="mb-4 text-sm text-amber-700" data-testid="qty-hidden">{dict.lot.hidden.replace("{n}", String(notConvertible)).replace("{unit}", unitLabel(want.unit, dict))}</p>}

      {products.length === 0 ? (
        // An empty kind of goods already offers the same buttons in its card above.
        (leaf && !filtered) || goodsOf.total > 0 ? null : <EmptyNote dict={dict} rfq={`/${lang}/rfq/new?${new URLSearchParams(Object.entries({ title: q ?? "", category: active ?? "", quantity: want ? String(want.qty) : "", unit: want && want.unit !== "auto" ? want.unit : "", destination: ctx ? cityName(ctx.to, lang) : "", destCountry: ctx?.to.country ?? "" }).filter(([, v]) => v))}`} />
      ) : (
        <>
          {calc && ctx && (
            <CalcTable
              city={ctx.to}
              offset={(page - 1) * PER_PAGE}
              lang={lang}
              dict={dict}
              rows={products.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((p) => ({ id: p.id, slug: p.slug, name: t(p.name, lang), unit: p.unit, currency: p.currency, price: lots.get(p.id)?.unitPrice ?? bestPrice(p), e: est.get(p.id) }))}
            />
          )}
          <TileGrid>{products.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} now={now} fav={favs.has(p.id)} to={toParam ?? null} lot={want ? { l: lots.get(p.id)!, e: est.get(p.id) ?? null, duty: duties.get(p.id) ?? null, sheet: sheets.get(p.id) ?? null } : null} query={query} />)}</TileGrid>
          {total > PER_PAGE && (
            <nav className="mt-8 flex flex-wrap gap-1.5" data-testid="pager">
              {Array.from({ length: Math.ceil(total / PER_PAGE) }, (_, i) => i + 1).map((n) => {
                const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && k !== "page" ? [[k, v]] : [])));
                if (n > 1) qs.set("page", String(n));
                return (
                  <Link key={n} href={`/${lang}/catalog${active ? `/${active}` : ""}${qs.size ? `?${qs}` : ""}`} className={`min-w-9 border px-3 py-1.5 text-center text-sm ${n === page ? "border-brand bg-brand text-white" : "border-line hover:border-brand"}`}>{n}</Link>
                );
              })}
            </nav>
          )}
        </>
      )}
      {goodsOf.items.length > 0 && <ItemsSection lang={lang} dict={dict} tree={tree} items={goodsOf.items} total={goodsOf.total} page={itemsPage} perPage={ITEMS_PER_PAGE} pageHref={itemsHref} converted={live} />}
      {/* Structured data once per page: in the visitor's view, which also knows the page number and filters. */}
      {live && <CatalogLd lang={lang} dict={dict} category={active} page={page} products={!filtered && sort === "new" ? products.filter((p) => !p.company.demo).slice((page - 1) * PER_PAGE, page * PER_PAGE) : null} />}
    </>
  );
}
