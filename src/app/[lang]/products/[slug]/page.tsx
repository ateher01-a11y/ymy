import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { OfferCard, VerifiedBadge } from "@/components/cards";
import { getCurrentUser } from "@/lib/auth";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { convert, countryName, formatMoney, formatNumber } from "@/lib/money";
import { getProductBySlug, getRates, getRoutesFrom } from "@/lib/queries";
import { site } from "@/config/site";
import { addToCart, toggleFavorite } from "@/app/actions/cart";
import { getFavoriteIds } from "@/lib/cart";
import { applyPromo, promoActive } from "@/lib/pricing";

// The slug is only known at request time, so the whole page streams inside <Suspense>.
export default function ProductPage({ params }: PageProps<"/[lang]/products/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
      <Product params={params} />
    </Suspense>
  );
}

async function Product({ params }: { params: PageProps<"/[lang]/products/[slug]">["params"] }) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, p, user, rates] = await Promise.all([getDictionary(lang), getProductBySlug(decodeURIComponent(slug)), getCurrentUser(), getRates()]);
  if (!p) notFound();
  const isOwner = !!user?.memberships.some((m) => m.companyId === p.companyId);
  if (!p.published && !isOwner) notFound();
  const [routes, favs] = await Promise.all([getRoutesFrom(p.originCountry), getFavoriteIds()]);
  const promo = promoActive(p);
  const fav = favs.has(p.id);
  const d = dict.product;
  const view = user?.currency && user.currency !== p.currency ? user.currency : p.currency === site.defaultCurrency ? null : site.defaultCurrency;
  const attrs = Array.isArray(p.attributes) ? (p.attributes as { key: string; value: string }[]) : [];
  const description = t(p.description, lang);

  return (
    <div className="space-y-8">
      <nav className="text-sm text-slate-500">
        <Link href={`/${lang}/catalog`} className="hover:underline">{dict.catalog.title}</Link> ·{" "}
        <Link href={`/${lang}/catalog?category=${p.category.slug}`} className="hover:underline">{t(p.category.name, lang)}</Link>
      </nav>
      {!p.published && <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">{d.draft}</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <header className="rounded-lg border border-slate-200 bg-white p-6">
            <h1 className="text-2xl font-bold">
              {promo && <span className="me-2 bg-ymyred px-2 py-0.5 align-middle text-base text-white" data-testid="promo-badge">−{p.promoPercent}%</span>}
              {t(p.name, lang)}
            </h1>
            <div className="mt-1 text-sm text-slate-600">
              {[p.brand, countryName(p.originCountry, lang)].filter(Boolean).join(" · ")}
            </div>
            {description && <p className="mt-4 whitespace-pre-line text-slate-700">{description}</p>}
          </header>

          <section className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="mb-3 font-semibold">{d.prices}</h2>
            <table className="w-full text-sm">
              <thead className="text-start text-slate-500">
                <tr>
                  <th className="py-1 text-start font-medium">{d.fromQty}</th>
                  <th className="py-1 text-end font-medium">{d.pricePer} ({p.currency})</th>
                  {view && <th className="py-1 text-end font-medium">{d.inYour} {view}</th>}
                  <th className="py-1 text-end font-medium">Incoterm</th>
                </tr>
              </thead>
              <tbody>
                {p.priceTiers.map((tier) => (
                  <tr key={tier.id} className="border-t border-slate-100">
                    <td className="py-2">{formatNumber(tier.minQty, lang)} {p.unit}</td>
                    <td className="py-2 text-end font-semibold">
                      {promo && <span className="me-2 font-normal text-slate-400 line-through">{formatMoney(tier.price, p.currency, lang)}</span>}
                      {formatMoney(applyPromo(Number(tier.price), p), p.currency, lang)}
                    </td>
                    {view && <td className="py-2 text-end text-slate-600">≈ {formatMoney(convert(applyPromo(Number(tier.price), p), p.currency, view, rates), view, lang)}</td>}
                    <td className="py-2 text-end">{tier.incoterm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {view && <p className="mt-2 text-xs text-slate-500">{d.convertedNote}</p>}
          </section>

          {(attrs.length > 0 || p.certificates.length > 0) && (
            <section className="rounded-lg border border-slate-200 bg-white p-6">
              <h2 className="mb-3 font-semibold">{d.attributes}</h2>
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                {attrs.map((a) => (
                  <div key={a.key} className="flex justify-between gap-3 border-b border-slate-100 pb-1">
                    <dt className="text-slate-500">{a.key}</dt>
                    <dd className="text-end">{a.value}</dd>
                  </div>
                ))}
              </dl>
              {p.certificates.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-slate-500">{d.certificates}:</span>
                  {p.certificates.map((c) => <span key={c} className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">{c}</span>)}
                </div>
              )}
            </section>
          )}

          <section>
            <h2 className="mb-3 font-semibold">{d.routes}</h2>
            {routes.length === 0 ? (
              <p className="text-sm text-slate-500">{d.noRoutes}</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {routes.map((o) => <OfferCard key={o.id} o={o} lang={lang} dict={dict} />)}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm">
            <h2 className="mb-3 font-semibold">{d.terms}</h2>
            <dl className="space-y-2">
              <div className="flex justify-between"><dt className="text-slate-500">{dict.catalog.moq}</dt><dd>{formatNumber(p.moq, lang)} {p.unit}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{dict.catalog.origin}</dt><dd>{countryName(p.originCountry, lang)}</dd></div>
              {p.leadTimeDays != null && <div className="flex justify-between"><dt className="text-slate-500">{dict.catalog.lead}</dt><dd>{p.leadTimeDays} {dict.catalog.days}</dd></div>}
              {p.stock != null && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">{dict.catalog.stock}</dt>
                  <dd className="text-end" data-testid="stock">
                    {Number(p.stock) > 0 ? `${formatNumber(p.stock, lang)} ${p.unit}` : dict.catalog.outOfStock}
                    {p.stockUpdatedAt && <span className="block text-xs text-slate-400">{d.stockUpdated} {p.stockUpdatedAt.toLocaleDateString(lang)}</span>}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3"><dt className="text-slate-500">{d.incoterms}</dt><dd className="text-end">{p.incoterms.join(", ")}</dd></div>
            </dl>
            {p.published && !isOwner && (
              <div className="mt-5 space-y-2">
                <form action={addToCart} className="flex gap-2">
                  <input type="hidden" name="productId" value={p.id} />
                  <input type="hidden" name="lang" value={lang} />
                  <input type="hidden" name="go" value="cart" />
                  <input name="quantity" type="number" min={Number(p.moq)} step="any" defaultValue={Number(p.moq)} aria-label={dict.cart.quantity} className="w-28 border border-blue-300 px-2 py-2" />
                  <button className="flex-1 bg-brand px-4 py-2.5 font-semibold text-white hover:bg-[#003eff]">{dict.site.card.toCart}</button>
                </form>
                <form action={toggleFavorite}>
                  <input type="hidden" name="productId" value={p.id} />
                  <input type="hidden" name="lang" value={lang} />
                  <button className="flex w-full items-center justify-center gap-2 border border-line px-4 py-2 text-slate-700 hover:border-brand">
                    <img src={fav ? "/img/favoriteActive.svg" : "/img/favorite.svg"} alt="" className="h-5 w-5" />
                    {fav ? dict.cart.inFavorites : dict.site.card.toFavorites}
                  </button>
                </form>
              </div>
            )}
            <Link href={`/${lang}/rfq/new?product=${p.slug}`} className="mt-3 block rounded-md bg-blue-700 px-4 py-2.5 text-center font-semibold text-white hover:bg-blue-800">
              {d.requestQuote}
            </Link>
            {isOwner && (
              <Link href={`/${lang}/account/products/${p.id}/edit`} className="mt-2 block rounded-md border border-slate-300 px-4 py-2 text-center font-medium text-slate-700 hover:bg-slate-50">
                {d.edit}
              </Link>
            )}
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm">
            <div className="text-xs uppercase text-slate-500">{d.supplier}</div>
            <div className="mt-1 flex flex-wrap items-center gap-2 font-semibold">
              {p.company.name}
              {p.company.verified && <VerifiedBadge label={dict.catalog.verified} />}
            </div>
            <div className="text-slate-600">{dict.auth.types[p.company.type]} · {countryName(p.company.country, lang)}</div>
            <div className="mt-2 text-slate-600">
              {dict.account.rating}: {p.company.rating ? Number(p.company.rating).toFixed(1) : dict.account.noRating} · {dict.account.deals}: {p.company.dealsDone}
            </div>
            <Link href={`/${lang}/companies/${p.company.id}`} className="mt-3 inline-block font-medium text-blue-700">{d.contact} →</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
