import { ExampleBadge, ExampleNote } from "@/components/site/example";
import { slugBase } from "@/lib/slug";
import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { ContactButton } from "@/components/contact-button";
import { SeenTracker } from "@/components/seen-tracker";
import { CompareButton, PriceAlertBox, RecentlyViewed } from "@/components/site/compare-alerts";
import { entryPrice } from "@/lib/alerts";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { OfferCard, VerifiedBadge } from "@/components/cards";
import { getCurrentUser } from "@/lib/auth";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { convert, countryName, formatMoney, formatNumber } from "@/lib/money";
import { getBoughtTogether, getProductBySlug, getProductReviews, getRates, getRoutesFrom, getAnalogs, isBestPrice } from "@/lib/queries";
import { site } from "@/config/site";
import { addToCart, toggleFavorite } from "@/app/actions/cart";
import { leaveProductReview, requestSample } from "@/app/actions/product-extras";
import { getFavoriteIds } from "@/lib/cart";
import { applyPromo, promoActive } from "@/lib/pricing";
import { ProductTile, TileRow, Zagolovok } from "@/components/site/product-tile";
import { Stars, flag } from "@/components/site/blocks";
import { SupplierTerms } from "@/components/site/supplier-terms";
import { LandedBox, unitLabel } from "@/components/site/landed";
import { WorldPriceBox } from "@/components/site/world-price";
import { parseWant, toProductUnits } from "@/lib/lot";
import { CapacityRows, CountryProduction } from "@/components/site/production";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { productImages, productSeo } from "@/lib/product-seo";
import { Breadcrumbs } from "@/components/site/breadcrumbs";
import { JsonLd } from "@/components/site/json-ld";
import { faqLd, productLd } from "@/lib/structured-data";
import { RichText } from "@/components/site/rich-text";
import { productSpecs } from "@/lib/specs";
import { faqPairs } from "@/lib/rich-text";
import { goodsTree } from "@/lib/goods";

export async function generateMetadata({ params }: PageProps<"/[lang]/products/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, p] = await Promise.all([getDictionary(lang), getProductBySlug(decodeURIComponent(slug))]);
  if (!p || !p.published) return { robots: { index: false } };
  const m = productSeo(p, lang, dict);
  return pageMeta({ lang, path: `/products/${p.slug}`, title: m.title, absoluteTitle: m.title.length > 60, description: m.description, images: productImages(p, lang), type: "product", noindex: p.company.demo });
}

type Params = PageProps<"/[lang]/products/[slug]">["params"];
type SP = PageProps<"/[lang]/products/[slug]">["searchParams"];

// The slug is only known at request time, so the whole page streams inside <Suspense>.
export default function ProductPage({ params, searchParams }: PageProps<"/[lang]/products/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-100" />}>
      <Product params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const box = "border border-line bg-white p-5";
const field = "w-full border border-blue-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand";

/** Product card of the old YMY.ru (catalog_tovari), extended for cross-border wholesale. */
async function Product({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, p, user, rates, sp] = await Promise.all([getDictionary(lang), getProductBySlug(decodeURIComponent(slug)), getCurrentUser(), getRates(), searchParams]);
  if (!p) notFound();
  const want = parseWant(sp.qty, sp.qu);
  const wantUnits = want ? (() => { const u = toProductUnits(want, p); return u == null ? null : Math.max(u, Number(p.moq)); })() : null;
  const isOwner = !!user?.memberships.some((m) => m.companyId === p.companyId);
  if (!p.published && !isOwner) notFound();
  const [routes, favs, similar, together, best, reviews] = await Promise.all([
    getRoutesFrom(p.originCountry), getFavoriteIds(), getAnalogs(p), getBoughtTogether(p.id), isBestPrice(p), getProductReviews(p.id),
  ]);
  const d = dict.product;
  const x = dict.productPage;
  const promo = promoActive(p);
  const fav = favs.has(p.id);
  const view = user?.currency && user.currency !== p.currency ? user.currency : p.currency === site.defaultCurrency ? null : site.defaultCurrency;
  const { specs, certificates } = productSpecs(p, lang, dict.productForm.hsCode);
  const description = t(p.description, lang);
  const faq = faqPairs(description).map(([q, a]) => ({ q, a }));
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.score, 0) / reviews.length : 0;
  const myReview = user ? reviews.find((r) => user.memberships.some((m) => m.companyId === r.companyId)) : undefined;
  const hidden = (
    <>
      <input type="hidden" name="productId" value={p.id} />
      <input type="hidden" name="lang" value={lang} />
    </>
  );
  const anchors = [["description", x.tabs.description], ["specs", x.tabs.specs], ["supplier", x.tabs.supplier], ["delivery", x.tabs.delivery], ["reviews", `${x.tabs.reviews} (${reviews.length})`]] as const;

  return (
    <div className="space-y-10">
      {p.published && (
        <>
          {/* og:type "product" as property= (the browser moves it into <head>); ./layout.tsx puts a name= copy into the first HTML. */}
          <meta property="og:type" content="product" />
          {p.priceTiers[0] && <meta property="product:price:amount" content={String(applyPromo(Number(p.priceTiers[0].price), p))} />}
          {p.priceTiers[0] && <meta property="product:price:currency" content={p.currency} />}
        </>
      )}
      {p.published && !p.company.demo && (
        <JsonLd data={[productLd({ ...p, images: productImages(p, lang, true) }, lang, dict, reviews), ...(faq.length ? [faqLd(faq)] : [])]} />
      )}
      <Breadcrumbs ld={p.published} items={[
        { name: dict.supplier.home, url: `/${lang}` },
        { name: dict.catalog.title, url: `/${lang}/catalog` },
        ...(await goodsTree()).path(p.category.slug).map((c) => ({ name: t(c.name, lang), url: `/${lang}/catalog/${c.slug}` })),
        { name: t(p.name, lang), url: `/${lang}/products/${p.slug}` },
      ]} />
      <ExampleNote of={p.company} dict={dict} />
      {!p.published && <p className="bg-amber-50 px-3 py-2 text-sm text-amber-800">{d.draft}</p>}
      {sp.request === "ok" && <p className="border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{x.requestSent}</p>}

      <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
        {/* Pictures */}
        <div>
          <div className="relative flex aspect-square items-center justify-center border border-line bg-white p-6">
            {promo && <span className="absolute start-0 top-0 bg-ymyred px-3 py-1 text-lg font-bold text-white" data-testid="promo-badge">−{p.promoPercent}%</span>}
            {/* No photo yet: the generated product card (name, price, supplier) instead of a category emoji. */}
            <img src={p.images[0] ?? `/${lang}/products/${p.slug}/card?f=sq`} alt={t(p.name, lang)} fetchPriority="high" className="max-h-full max-w-full object-contain" />
          </div>
          {p.images.length > 1 && (
            <div className="mt-3 flex gap-2">
              {p.images.slice(0, 4).map((src, i) => <img key={src} src={src} alt={`${t(p.name, lang)}, ${i + 1}`} loading="lazy" className="h-20 w-20 border border-line object-contain p-1" />)}
            </div>
          )}
        </div>

        {/* Buy box */}
        <div className="space-y-5">
          <div>
            {best && <span className="mb-2 inline-flex items-center gap-1.5 bg-emerald-600 px-2.5 py-1 text-xs font-bold tracking-wide text-white" data-testid="best-price"><img src="/img/bestprice.png" alt="" className="h-4 w-4" />{x.bestPrice}</span>}
            <h1 className="text-[30px] leading-tight text-black">{t(p.name, lang)}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted">
              {p.brand && <Link href={`/${lang}/brands/${slugBase(p.brand)}`} className="hover:text-brand">{p.brand}</Link>}
              <span>{flag(p.originCountry)} {countryName(p.originCountry, lang)}</span>
              {p.sku && <span>{x.sku}: {p.sku}</span>}
              <a href="#reviews" className="hover:text-brand"><Stars value={avg} /> {x.reviewsCount.replace("{n}", String(reviews.length))}</a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border border-line bg-tile-light px-4 py-3 text-sm">
            <span className="text-muted">{dict.site.card.supplier}:</span>
            <Link href={`/${lang}/companies/${urlKey(p.company)}`} className="font-bold text-navy hover:underline">{p.company.name}</Link>
            {p.company.verified && <VerifiedBadge label={dict.catalog.verified} />}
            <span className="text-muted">{flag(p.company.country)} {countryName(p.company.country, lang)}</span>
            {p.company.rating && <span><Stars value={Number(p.company.rating)} size="text-sm" /></span>}
          </div>

          <div className="space-y-2" data-testid="tier-prices">
            {p.priceTiers.map((tier) => (
              <div key={tier.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
                <span className="text-sm text-muted">{x.priceFrom.replace("{unit}", unitLabel(p.unit, dict)).replace("{n}", formatNumber(tier.minQty, lang))} · {tier.incoterm}</span>
                <span>
                  {promo && <span className="me-2 text-slate-400 line-through">{formatMoney(tier.price, p.currency, lang)}</span>}
                  <b className="text-[22px] text-black">{formatMoney(applyPromo(Number(tier.price), p), p.currency, lang)}</b>
                  {view && <span className="ms-2 text-xs text-muted">≈ {formatMoney(convert(applyPromo(Number(tier.price), p), p.currency, view, rates), view, lang)}</span>}
                </span>
              </div>
            ))}
            {view && <p className="text-xs text-muted">{d.convertedNote}</p>}
          </div>

          {p.priceTiers[0] && (
            <Suspense fallback={<div className="h-24 border border-line" />}>
              <LandedBox p={p} price={applyPromo(Number(p.priceTiers[0].price), p)} incoterm={p.priceTiers[0].incoterm} moq={Number(p.moq)} lang={lang} dict={dict} want={want} self={`/${lang}/products/${p.slug}`} pay={typeof sp.pay === "string" ? sp.pay : null} insp={sp.insp === "1"} />
            </Suspense>
          )}

          {p.priceTiers[0] && (
            <Suspense fallback={null}>
              <WorldPriceBox p={p} price={Math.min(...p.priceTiers.map((x) => applyPromo(Number(x.price), p)))} incoterm={p.priceTiers.reduce((m, x) => (Number(x.price) < Number(m.price) ? x : m)).incoterm} lang={lang} dict={dict} />
            </Suspense>
          )}

          {p.published && !isOwner && (
            <div className="space-y-3">
              <form action={addToCart} data-testid="buy-form" className="flex gap-2">
                {hidden}
                <input type="hidden" name="go" value="cart" />
                <input name="quantity" type="number" min={Number(p.moq)} step="any" defaultValue={wantUnits ?? Number(p.moq)} aria-label={dict.cart.quantity} className="w-32 border border-blue-300 px-3 py-3" />
                <span className="self-center text-muted">{unitLabel(p.unit, dict)}</span>
                <button className="flex-1 bg-brand px-6 py-3 text-lg text-white hover:bg-[#003eff]">{x.addToCart}</button>
              </form>
              <div className="flex flex-wrap gap-2">
                <form action={toggleFavorite}>
                  {hidden}
                  <button className="flex items-center gap-2 border border-line px-4 py-2 text-sm text-slate-700 hover:border-brand">
                    <img loading="lazy" src={fav ? "/img/favoriteActive.svg" : "/img/favorite.svg"} alt="" className="h-5 w-5" />
                    {fav ? dict.cart.inFavorites : dict.site.card.toFavorites}
                  </button>
                </form>
                <Link href={`/${lang}/rfq/new?product=${p.slug}`} className="border border-brand px-4 py-2 text-sm text-brand hover:bg-brand hover:text-white">{d.requestQuote}</Link>
              </div>
              <div className="flex flex-wrap gap-3"><CompareButton id={p.id} lang={lang} dict={dict} back={`/${lang}/products/${p.slug}`} /></div>
              <PriceAlertBox productId={p.id} currency={p.currency} price={entryPrice(p)} lang={lang} dict={dict} signedIn={!!user} state={typeof sp.alert === "string" ? sp.alert : undefined} />
              <ContactButton lang={lang} dict={dict} to={p.company.id} subject={t(p.name, lang)} contextType="PRODUCT" contextId={p.id} label={dict.bx.chat.writeSupplier} signedIn={!!user} />
              <details className="border border-line px-4 py-3 text-sm" data-testid="request-sample">
                <summary className="cursor-pointer font-medium text-brand">{x.request}</summary>
                <form action={requestSample} className="mt-3 space-y-2">
                  {hidden}
                  <select name="kind" className={field} defaultValue="SAMPLE">
                    {(["SAMPLE", "VISIT", "TEST"] as const).map((k) => <option key={k} value={k}>{x.requestKinds[k]}</option>)}
                  </select>
                  <textarea name="note" rows={2} placeholder={x.requestNote} className={field} />
                  <button className="bg-brand px-5 py-2 text-white">{x.requestSend}</button>
                </form>
              </details>
            </div>
          )}
          {isOwner && (
            <Link href={`/${lang}/account/products/${p.id}/edit`} className="inline-block border border-line px-4 py-2 text-sm hover:border-brand">{d.edit}</Link>
          )}

          <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
            <dt className="text-muted">{dict.catalog.moq}</dt><dd>{formatNumber(p.moq, lang)} {unitLabel(p.unit, dict)}</dd>
            {p.leadTimeDays != null && <><dt className="text-muted">{dict.catalog.lead}</dt><dd>{p.leadTimeDays} {dict.catalog.days}</dd></>}
            {p.stock != null && (
              <>
                <dt className="text-muted">{dict.catalog.stock}</dt>
                <dd data-testid="stock">
                  {Number(p.stock) > 0 ? `${formatNumber(p.stock, lang)} ${unitLabel(p.unit, dict)}` : dict.catalog.outOfStock}
                  {p.stockUpdatedAt && <span className="block text-xs text-slate-400">{d.stockUpdated} {p.stockUpdatedAt.toLocaleDateString(lang)}</span>}
                </dd>
              </>
            )}
            <CapacityRows p={p} lang={lang} dict={dict} />
            <dt className="text-muted">{d.incoterms}</dt><dd>{p.incoterms.join(", ")}</dd>
          </dl>
        </div>
      </div>

      <nav className="flex flex-wrap gap-0 border-b border-line">
        {anchors.map(([id, label]) => <a key={id} href={`#${id}`} className="border-b-2 border-transparent px-5 py-3 text-[17px] text-navy hover:border-brand">{label}</a>)}
      </nav>

      <section id="description" className="scroll-mt-4">
        <Zagolovok title={x.tabs.description} />
        {description ? <RichText text={description} /> : <p className="text-[17px] leading-7 text-slate-700">{x.noDescription}</p>}
      </section>

      <section id="specs" className="scroll-mt-4">
        <Zagolovok title={x.tabs.specs} />
        {specs.length === 0 && certificates.length === 0 ? (
          <p className="text-muted">{x.noSpecs}</p>
        ) : (
          <>
            <dl className="grid gap-x-10 gap-y-2 text-[15px] sm:grid-cols-2">
              {specs.map((a) => (
                <div key={a.key} className="flex justify-between gap-3 border-b border-dotted border-line pb-1">
                  <dt className="text-muted">{a.key}</dt><dd className="text-end">{a.value}</dd>
                </div>
              ))}
            </dl>
            {certificates.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">{d.certificates}:</span>
                {certificates.map((c) => <span key={c} className="border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">{c}</span>)}
              </div>
            )}
          </>
        )}
      </section>

      <Suspense fallback={null}>
        <CountryProduction p={p} lang={lang} dict={dict} />
      </Suspense>

      <section id="supplier" className="scroll-mt-4">
        <Zagolovok title={x.tabs.supplier} href={`/${lang}/companies/${urlKey(p.company)}`} linkLabel={x.supplierPage} />
        <div className="grid gap-6 border border-line p-5 md:grid-cols-[1fr_2fr]">
          <div className="text-sm">
            <div className="text-lg font-bold text-navy">{p.company.name}</div>
            <div className="text-muted">{dict.auth.types[p.company.type]} · {countryName(p.company.country, lang)}</div>
            <div className="mt-2 text-muted">
              {dict.account.rating}: {p.company.rating ? Number(p.company.rating).toFixed(1) : dict.account.noRating} · {dict.account.deals}: {p.company.dealsDone}
            </div>
          </div>
          <SupplierTerms c={p.company} lang={lang} dict={dict} compact />
        </div>
      </section>

      <section id="delivery" className="scroll-mt-4">
        <Zagolovok title={d.routes} href={`/${lang}/logistics`} linkLabel={dict.site.showAll} />
        {routes.length === 0 ? (
          <p className="text-sm text-muted">{d.noRoutes}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {routes.map((o) => <OfferCard key={o.id} o={o} lang={lang} dict={dict} />)}
          </div>
        )}
      </section>

      {together.length > 0 && (
        <section data-testid="bought-together">
          <Zagolovok title={x.together} />
          <TileRow>{together.map((q) => <ProductTile key={q.id} p={q} lang={lang} dict={dict} fav={favs.has(q.id)} />)}</TileRow>
        </section>
      )}

      {similar.length > 0 && (
        <section data-testid="similar">
          <Zagolovok title={dict.production.analogs} href={p.hsCode ? `/${lang}/catalog?hs=${p.hsCode}` : `/${lang}/catalog/${p.category.slug}`} linkLabel={dict.site.showAll} />
          <TileRow>{similar.map((q) => <ProductTile key={q.id} p={q} lang={lang} dict={dict} fav={favs.has(q.id)} />)}</TileRow>
        </section>
      )}

      <RecentlyViewed lang={lang} dict={dict} except={p.id} />
      <SeenTracker id={p.id} />

      <section id="reviews" className="scroll-mt-4">
        <Zagolovok title={x.tabs.reviews} />
        {sp.review === "ok" && <p className="mb-3 text-sm text-emerald-700" role="status">✓ {x.reviewSaved}</p>}
        {reviews.length === 0 ? (
          <p className="mb-4 text-muted">{x.noReviews}</p>
        ) : (
          <div className="mb-6 space-y-3" data-testid="product-reviews">
            {reviews.map((r) => (
              <div key={r.id} className="border border-line p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars value={r.score} /> <b>{r.company.name}</b>
                  {r.verified && <span className="bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">✓ {x.verifiedPurchase}</span>}
                  <span className="text-muted">· {new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(r.createdAt)}</span>
                </div>
                {r.text && <p className="mt-1 whitespace-pre-line text-slate-700">{r.text}</p>}
              </div>
            ))}
          </div>
        )}
        {!isOwner && (
          user ? (
            <form action={leaveProductReview} className="max-w-2xl space-y-3 border border-line bg-tile-light/50 p-5" data-testid="review-form">
              {hidden}
              <div className="font-medium">{myReview ? x.updateReview : x.writeReview}</div>
              <label className="block text-sm">{x.score}
                <select name="score" defaultValue={String(myReview?.score ?? 5)} className={`${field} mt-1 max-w-40`}>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}
                </select>
              </label>
              <textarea name="text" rows={3} defaultValue={myReview?.text ?? ""} placeholder={x.reviewPlaceholder} className={field} />
              <button className="bg-brand px-6 py-2.5 text-white">{x.sendReview}</button>
            </form>
          ) : (
            <p className="text-sm"><Link href={`/${lang}/login?next=${encodeURIComponent(`/${lang}/products/${p.slug}`)}`} className="text-brand underline">{dict.site.signIn}</Link> — {x.loginToReview}</p>
          )
        )}
      </section>
    </div>
  );
}
