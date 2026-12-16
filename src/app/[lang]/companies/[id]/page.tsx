import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getFavoriteIds } from "@/lib/cart";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { ProductTile, TileGrid, Zagolovok } from "@/components/site/product-tile";
import { EmptyNote, Stars, flag } from "@/components/site/blocks";
import { SupplierTerms, supplierBadges } from "@/components/site/supplier-terms";
import { VerifiedBadge } from "@/components/cards";

// The company id is only known at request time, so the whole page streams inside <Suspense>.
export default function CompanyPage({ params }: PageProps<"/[lang]/companies/[id]">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
      <Company params={params} />
    </Suspense>
  );
}

async function Company({ params }: { params: PageProps<"/[lang]/companies/[id]">["params"] }) {
  await connection();
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, user, favs] = await Promise.all([getDictionary(lang), getCurrentUser(), getFavoriteIds()]);
  const c = await db.company.findUnique({
    where: { id },
    include: {
      products: { where: { published: true }, include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } }, orderBy: { createdAt: "desc" } },
      reviewsGot: { where: { hidden: false }, include: { author: true }, orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!c || c.blocked) notFound();
  const productReviews = await db.productReview.aggregate({ where: { product: { companyId: c.id }, hidden: false }, _avg: { score: true }, _count: true });
  const prodReviews = await db.productReview.findMany({
    where: { product: { companyId: c.id }, hidden: false },
    include: { product: { select: { name: true, slug: true } }, company: { select: { name: true } } },
    orderBy: { createdAt: "desc" }, take: 20,
  });
  const s = dict.supplier;
  const about = t(c.description, lang);
  const badges = supplierBadges(c, dict);
  const isSeller = ["MANUFACTURER", "SUPPLIER", "PLATFORM"].includes(c.type);
  const rating = c.rating ? Number(c.rating) : productReviews._avg.score ?? 0;

  return (
    <div className="space-y-10">
      <nav className="text-sm text-muted">
        <Link href={`/${lang}`} className="hover:underline">{s.home}</Link> / <Link href={`/${lang}/suppliers`} className="hover:underline">{dict.site.suppliersTitle}</Link> / {c.name}
      </nav>

      <header className="flex flex-wrap items-start gap-6 border border-line p-6">
        <div className="flex h-28 w-40 shrink-0 items-center justify-center border border-line bg-white p-3 text-center text-lg font-bold text-navy">
          {c.logoUrl ? <img src={c.logoUrl} alt={c.name} className="max-h-full max-w-full object-contain" /> : c.name}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[30px] leading-tight text-black">{c.name}</h1>
            {c.verified && <VerifiedBadge label={dict.account.verified} />}
          </div>
          <div className="mt-1 text-muted">
            {dict.auth.types[c.type]} · {flag(c.country)} {[c.city, countryName(c.country, lang)].filter(Boolean).join(", ")}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
            {rating > 0 && <span><Stars value={rating} /> {rating.toFixed(1)}</span>}
            <span className="text-muted">{s.reviewsCount.replace("{n}", String(c.reviewsGot.length + productReviews._count))}</span>
            <span className="text-muted">{dict.account.deals}: {c.dealsDone}</span>
            {isSeller && <span className="text-muted">{c.products.length} {dict.site.productsCount}</span>}
            {c.website && <a href={c.website} rel="nofollow noopener" target="_blank" className="text-brand hover:underline">{c.website}</a>}
          </div>
          {badges.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2" data-testid="supplier-badges">
              {badges.map((b) => <span key={b} className="border border-brand/30 bg-tile-light px-2.5 py-1 text-xs font-medium text-brand">{b}</span>)}
            </div>
          )}
          {c.awards.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {c.awards.map((a) => <span key={a} className="bg-amber-50 px-2 py-1 text-amber-800">🏆 {a}</span>)}
            </div>
          )}
        </div>
      </header>

      {c.regularOffer && (
        <div className="flex flex-wrap items-center justify-between gap-4 border border-navy bg-tile px-6 py-5 text-navy" data-testid="regular-offer">
          <div>
            <b>{s.regularTitle}</b>
            <p className="mt-1">{user ? c.regularOffer : s.regularLogin}</p>
          </div>
          {!user && <Link href={`/${lang}/register`} className="bg-brand px-6 py-2.5 text-white">{dict.site.register}</Link>}
        </div>
      )}

      <div className="grid gap-10 lg:grid-cols-3">
        <div className="space-y-10 lg:col-span-2">
          {isSeller && (
            <section>
              <Zagolovok title={s.products} />
              {c.products.length ? (
                <TileGrid>{c.products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileGrid>
              ) : (
                <EmptyNote dict={dict} />
              )}
            </section>
          )}
          {about && (
            <section>
              <Zagolovok title={s.about} />
              <p className="whitespace-pre-line text-[17px] leading-7 text-slate-700">{about}</p>
            </section>
          )}
          <section>
            <Zagolovok title={dict.reviews.title} />
            {c.reviewsGot.length + prodReviews.length === 0 ? (
              <p className="text-sm text-muted">{dict.reviews.none}</p>
            ) : (
              <div className="space-y-3">
                {c.reviewsGot.map((r) => (
                  <div key={r.id} className="border border-line p-4 text-sm">
                    <div><Stars value={r.score} /> · {dict.reviews.from} {r.author.name} · {new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(r.createdAt)}</div>
                    {r.comment && <p className="mt-1 text-slate-700">{r.comment}</p>}
                  </div>
                ))}
                {prodReviews.map((r) => (
                  <div key={r.id} className="border border-line p-4 text-sm" data-testid="supplier-product-review">
                    <div><Stars value={r.score} /> · {dict.reviews.from} {r.company.name} · <Link href={`/${lang}/products/${r.product.slug}`} className="text-brand hover:underline">{t(r.product.name, lang)}</Link> · {new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(r.createdAt)}</div>
                    {r.text && <p className="mt-1 text-slate-700">{r.text}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
        {isSeller && (
          <aside className="space-y-6 border border-line bg-tile-light/40 p-5">
            <SupplierTerms c={c} lang={lang} dict={dict} />
            {(c.priceFileUrl || c.inventorySystem) && (
              <div className="space-y-1 text-sm">
                {c.priceFileUrl && <a href={c.priceFileUrl} rel="nofollow noopener" target="_blank" className="block text-brand hover:underline">{s.priceFile} ↓</a>}
                {c.inventorySystem && <div className="text-muted">{s.inventorySystem}: {c.inventorySystem}</div>}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
