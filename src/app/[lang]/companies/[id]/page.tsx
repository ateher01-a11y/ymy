import { urlKey } from "@/lib/slug";
import { isCuid } from "@/lib/slug";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getFavoriteIds } from "@/lib/cart";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { countryName, formatNumber } from "@/lib/money";
import { applyPromo } from "@/lib/pricing";
import { ProductTile, TileGrid, Zagolovok } from "@/components/site/product-tile";
import { EmptyNote, Stars, flag } from "@/components/site/blocks";
import { SupplierTerms, supplierBadges } from "@/components/site/supplier-terms";
import { VerifiedBadge } from "@/components/cards";
import { ContactButton } from "@/components/contact-button";
import { LevelBadge, TrustPanel } from "@/components/site/trust";
import { responseStats } from "@/lib/trust";
import { setVerifyLevel } from "@/app/actions/showcase";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbLd, companyLd } from "@/lib/structured-data";

export async function generateMetadata({ params }: PageProps<"/[lang]/companies/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, c] = await Promise.all([getDictionary(lang), db.company.findUnique({ where: isCuid(id) ? { id } : { slug: id }, include: { _count: { select: { products: { where: { published: true } } } } } })]);
  if (!c || c.blocked) return { robots: { index: false } };
  const fill = (s: string) =>
    s.replaceAll("{name}", c.name).replaceAll("{type}", lang === "de" ? dict.auth.types[c.type] : dict.auth.types[c.type].toLowerCase()).replaceAll("{country}", countryName(c.country, lang)).replaceAll("{city}", c.city ? `, ${c.city}` : "")
      .replaceAll("{products}", String(c._count.products)).replaceAll("{verified}", c.verified ? dict.seo.verified : "")
      .replaceAll("{Type}", ((x) => x.charAt(0).toUpperCase() + x.slice(1))(dict.auth.types[c.type]));
  return pageMeta({ lang, path: `/companies/${urlKey(c)}`, title: fill(dict.seo.company.title), description: fill(dict.seo.company.description), images: c.logoUrl ? [c.logoUrl] : [] });
}

// The company id is only known at request time, so the whole page streams inside <Suspense>.
export default function CompanyPage({ params, searchParams }: PageProps<"/[lang]/companies/[id]">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
      <Company params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const PER = [12, 24, 48, 96];
const SORTS = ["new", "cheap", "expensive", "capacity", "stock", "name"] as const;
type Sort = (typeof SORTS)[number];

async function Company({ params, searchParams }: { params: PageProps<"/[lang]/companies/[id]">["params"]; searchParams: PageProps<"/[lang]/companies/[id]">["searchParams"] }) {
  await connection();
  const { lang, id } = await params;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const q = one(sp.q)?.trim().slice(0, 100) ?? "";
  const cat = one(sp.cat) ?? "";
  const sort: Sort = (SORTS as readonly string[]).includes(one(sp.sort) ?? "") ? (one(sp.sort) as Sort) : "new";
  if (!hasLocale(lang)) notFound();
  const [dict, user, favs] = await Promise.all([getDictionary(lang), getCurrentUser(), getFavoriteIds()]);
  const c = await db.company.findUnique({
    where: isCuid(id) ? { id } : { slug: id },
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
  // Listing of the supplier's goods: search, category, sort and pages (a producer can have thousands of items).
  type Item = NonNullable<typeof c>["products"][number];
  const cats = [...new Map(c.products.map((p) => [p.category.slug, p.category])).values()]
    .map((k) => ({ slug: k.slug, name: t(k.name, lang), n: c.products.filter((p) => p.category.slug === k.slug).length }))
    .sort((a, b) => b.n - a.n);
  const ql = q.toLowerCase();
  const price = (p: Item) => Math.min(...p.priceTiers.map((x) => applyPromo(Number(x.price), p)));
  const sorters: Record<Sort, (a: Item, b: Item) => number> = {
    new: () => 0,
    cheap: (a, b) => price(a) - price(b),
    expensive: (a, b) => price(b) - price(a),
    capacity: (a, b) => Number(b.capacityMonth ?? -1) - Number(a.capacityMonth ?? -1),
    stock: (a, b) => Number(b.stock ?? -1) - Number(a.stock ?? -1),
    name: (a, b) => t(a.name, lang).localeCompare(t(b.name, lang), lang),
  };
  const listed = c.products
    .filter((p) => (!cat || p.category.slug === cat) && (!ql || `${t(p.name, lang)} ${p.sku ?? ""} ${p.hsCode ?? ""}`.toLowerCase().includes(ql)))
    .sort(sorters[sort]);
  const PER_PAGE = PER.includes(Number(one(sp.per))) ? Number(one(sp.per)) : 24;
  const pages = Math.max(1, Math.ceil(listed.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(one(sp.page)) || 1)));
  const shown = listed.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const href = (patch: Record<string, string | null>) => {
    const qs = new URLSearchParams(Object.entries({ q, cat, sort: sort === "new" ? "" : sort, per: PER_PAGE === 24 ? "" : String(PER_PAGE), page: "", ...patch }).flatMap(([k, v]) => (v ? [[k, v]] : [])));
    return `/${lang}/companies/${urlKey(c)}${qs.size ? `?${qs}` : ""}#goods`;
  };
  const L = dict.supplierListing;
  const s = dict.supplier;
  const about = t(c.description, lang);
  const badges = supplierBadges(c, dict);
  const isSeller = ["MANUFACTURER", "SUPPLIER", "PLATFORM"].includes(c.type);
  const rating = c.rating ? Number(c.rating) : productReviews._avg.score ?? 0;

  return (
    <div className="space-y-10">
      <JsonLd data={[companyLd(c, lang, { products: c.products.length, reviewCount: c.reviewsGot.length + productReviews._count, categories: cats.map((k) => k.name) }), breadcrumbLd([{ name: s.home, url: `/${lang}` }, { name: dict.site.suppliersTitle, url: `/${lang}/suppliers` }, { name: c.name, url: `/${lang}/companies/${urlKey(c)}` }])]} />
      <nav className="text-sm text-muted">
        <Link href={`/${lang}`} className="hover:underline">{s.home}</Link> / <Link href={`/${lang}/suppliers`} className="hover:underline">{dict.site.suppliersTitle}</Link> / {c.name}
      </nav>

      <header className="flex flex-wrap items-start gap-4 border border-line p-4 sm:gap-6 sm:p-6">
        <div className="flex h-20 w-32 shrink-0 items-center sm:h-28 sm:w-40 justify-center border border-line bg-white p-3 text-center text-lg font-bold text-navy">
          {c.logoUrl ? <img src={c.logoUrl} alt={c.name} className="max-h-full max-w-full object-contain" /> : c.name}
        </div>
        <div className="min-w-0 flex-[1_1_16rem]">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[26px] sm:text-[30px] leading-tight text-black">{c.name}</h1>
            {c.verified && <VerifiedBadge label={dict.account.verified} />}
            <LevelBadge c={c} dict={dict} />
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
          {!user?.memberships.some((m) => m.companyId === c.id) && (
            <div className="mt-4 max-w-md">
              <ContactButton lang={lang} dict={dict} to={c.id} subject={c.name} contextType="COMPANY" contextId={c.id} label={isSeller ? dict.bx.chat.writeSupplier : dict.bx.chat.write} signedIn={!!user} compact />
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

      <section>
        <Zagolovok title={dict.bx.trust.title} />
        <TrustPanel c={c} lang={lang} dict={dict} stats={await responseStats(c.id)} />
        {user?.isAdmin && (
          <form action={setVerifyLevel} className="mt-3 flex items-center gap-2 text-sm" data-testid="admin-level">
            <input type="hidden" name="lang" value={lang} /><input type="hidden" name="companyId" value={c.id} />
            <span className="text-muted">{dict.bx.trust.admin.title}</span>
            <select name="level" defaultValue={String(c.verifyLevel)} className="border border-line px-2 py-1">{[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select>
            <button className="border border-line px-3 py-1">{dict.bx.trust.admin.set}</button>
          </form>
        )}
      </section>

      <div className="grid gap-10 lg:grid-cols-3">
        <div className="space-y-10 lg:col-span-2">
          {isSeller && shown.some((p) => p.capacityMonth != null) && (
            <section data-testid="company-capacity">
              <Zagolovok title={dict.production.companyTitle} />
              <div className="overflow-x-auto border border-line">
                <table className="w-full text-sm">
                  <thead className="bg-tile-light/60 text-xs text-muted">
                    <tr>{[dict.production.colProduct, dict.production.colStock, dict.production.colMonth, dict.production.colMax, dict.production.colRamp].map((h) => <th key={h} className="px-3 py-2 text-start font-normal">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {shown.filter((p) => p.capacityMonth != null).map((p) => (
                      <tr key={p.id} className="border-t border-line" data-testid="capacity-row">
                        <td className="px-3 py-1.5"><Link href={`/${lang}/products/${p.slug}`} className="text-brand hover:underline">{t(p.name, lang)}</Link></td>
                        <td className="whitespace-nowrap px-3 py-1.5">{p.stock != null ? `${formatNumber(p.stock, lang)} ${p.unit}` : "—"}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 font-medium">{formatNumber(p.capacityMonth!, lang)} {p.unit}</td>
                        <td className="whitespace-nowrap px-3 py-1.5">{p.capacityMaxMonth != null ? `${formatNumber(p.capacityMaxMonth, lang)} ${p.unit}` : "—"}</td>
                        <td className="whitespace-nowrap px-3 py-1.5">{p.capacityRampDays != null ? dict.production.days.replace("{n}", String(p.capacityRampDays)) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {isSeller && (
            <section id="goods" className="scroll-mt-4" data-testid="supplier-goods">
              <Zagolovok title={s.products} />
              {c.products.length > 0 && (
                <>
                  <form action={`/${lang}/companies/${urlKey(c)}#goods`} className="mb-3 flex flex-wrap items-center gap-3 text-sm" data-testid="goods-filter">
                    <input type="search" name="q" defaultValue={q} placeholder={L.search} className="min-w-0 flex-[1_1_13rem] border border-line px-3 py-1.5" />
                    {cat && <input type="hidden" name="cat" value={cat} />}
                    <label className="flex min-w-0 max-w-full items-center gap-2">{dict.catalogPage.sort}
                      <select name="sort" defaultValue={sort} className="border border-line bg-white px-2 py-1.5" data-testid="goods-sort">
                        <option value="new">{dict.catalogPage.sortNew}</option>
                        <option value="cheap">{dict.catalogPage.sortCheap}</option>
                        <option value="expensive">{dict.catalogPage.sortExpensive}</option>
                        <option value="capacity">{L.sortCapacity}</option>
                        <option value="stock">{L.sortStock}</option>
                        <option value="name">{L.sortName}</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2">{L.perPage}
                      <select name="per" defaultValue={String(PER_PAGE)} className="border border-line bg-white px-2 py-1.5" data-testid="goods-per">
                        {PER.map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </label>
                    <button className="bg-brand px-4 py-1.5 text-white">{L.apply}</button>
                  </form>
                  {cats.length > 1 && (
                    <div className="mb-4 flex flex-wrap gap-2 text-sm" data-testid="goods-cats">
                      <Link href={href({ cat: null })} className={`border px-2.5 py-1 ${!cat ? "border-brand bg-brand text-white" : "border-line hover:border-brand"}`}>{dict.catalogPage.all} ({c.products.length})</Link>
                      {cats.map((k) => (
                        <Link key={k.slug} href={href({ cat: k.slug })} className={`border px-2.5 py-1 ${cat === k.slug ? "border-brand bg-brand text-white" : "border-line hover:border-brand"}`}>{k.name} ({k.n})</Link>
                      ))}
                    </div>
                  )}
                  <p className="mb-3 text-sm text-muted" data-testid="goods-count">
                    {L.shown.replace("{from}", String(listed.length ? (page - 1) * PER_PAGE + 1 : 0)).replace("{to}", String((page - 1) * PER_PAGE + shown.length)).replace("{n}", String(listed.length))}
                  </p>
                </>
              )}
              {shown.length ? (
                <TileGrid>{shown.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} fav={favs.has(p.id)} />)}</TileGrid>
              ) : (
                <EmptyNote dict={dict} />
              )}
              {pages > 1 && (
                <nav className="mt-6 flex flex-wrap gap-2" data-testid="goods-pages">
                  {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 2).map((n, i, arr) => (
                    <Link key={n} data-gap={i > 0 && n - arr[i - 1] > 1 ? "1" : undefined} href={href({ page: n > 1 ? String(n) : null })} className={`min-w-9 border px-3 py-1.5 text-center text-sm data-[gap]:ms-6 ${n === page ? "border-brand bg-brand text-white" : "border-line hover:border-brand"}`}>{n}</Link>
                  ))}
                </nav>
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
