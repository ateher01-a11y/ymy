import Link from "next/link";
import { InDisplay } from "@/components/site/fx";
import { flag } from "@/components/site/blocks";
import { TileGrid } from "@/components/site/product-tile";
import { unitLabel } from "@/components/site/landed";
import type { GoodsTree } from "@/lib/goods";
import { t, type Dictionary, type Locale } from "@/lib/i18n";
import { attrLabel } from "@/lib/attr-labels";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import type { ItemMatch, ItemTile } from "@/lib/producer-items";

/** Stands where a photo would be: the section's sign and "photos on request" (pictures of other sites are not copied). */
export function NoPhoto({ icon, label, className = "" }: { icon: string | null | undefined; label: string; className?: string }) {
  return (
    <span className={`flex flex-col items-center justify-center gap-2 bg-tile-light text-center ${className}`}>
      <span aria-hidden className="text-5xl opacity-70">{icon ?? "📦"}</span>
      <span className="text-xs text-muted">{label}</span>
    </span>
  );
}

/** "≈ 1 500 ₽ / m²" with its mark, or "price on request". The unit is shown only when the company's site states it. */
export function ApproxPrice({ price, currency, unit, lang, dict, big = false }: { price: number | null; currency: string | null; unit: string | null; lang: Locale; dict: Dictionary; big?: boolean }) {
  const x = dict.producerItems;
  if (price == null || !currency) return <div className={`font-semibold text-navy ${big ? "text-2xl" : "text-[15px]"}`} data-testid="item-price">{x.onRequest}</div>;
  return (
    <div data-testid="item-price">
      <div className="text-xs text-amber-800">{x.approx}</div>
      <div className={`font-semibold text-black ${big ? "text-3xl" : "text-lg"}`}>≈ {formatMoney(price, currency, lang)}{unit && <span className="text-sm font-normal text-muted"> / {unitLabel(unit, dict)}</span>}</div>
    </div>
  );
}

/** Card of a product read from its maker's site: no cart, an approximate price, a request button. `converted`: also in the visitor's currency (reads cookies). */
export function ItemCard({ i, tree, lang, dict, converted = false }: { i: ItemTile; tree: GoodsTree; lang: Locale; dict: Dictionary; converted?: boolean }) {
  const x = dict.producerItems;
  const href = `/${lang}/goods/${i.slug}`;
  const cat = tree.byId.get(i.categoryId);
  return (
    <article className="flex w-[255px] shrink-0 flex-col border border-line bg-white p-4 transition hover:shadow-[0_4px_18px_rgba(53,67,105,0.18)]" data-testid="item-card">
      <h3 className="line-clamp-2 min-h-[40px] text-[15px] font-medium leading-5"><Link href={href} className="hover:text-brand" lang={i.lang ?? undefined} dir="auto">{i.name}</Link></h3>
      <div className="mt-1 truncate text-xs text-muted">{flag(i.country)} <Link href={`/${lang}/producers/${i.producerSlug}`} className="hover:text-brand" title={countryName(i.country, lang)}>{i.producer}</Link></div>
      <Link href={href} tabIndex={-1} aria-hidden className="my-3 flex h-[120px]"><NoPhoto icon={cat?.icon} label={x.noPhoto} className="w-full" /></Link>
      {cat && <div className="mb-2 truncate text-xs"><Link href={`/${lang}/catalog/${cat.slug}`} className="text-brand hover:underline">{t(cat.name, lang)}</Link></div>}
      {i.attributes.length > 0 && (
        <dl className="mb-2 space-y-0.5 text-xs" data-testid="item-attrs">
          {i.attributes.map((a) => <div key={a.key} className="line-clamp-2" dir="auto"><dt className="inline text-muted">{attrLabel(a.key, lang)}: </dt><dd className="inline text-slate-800">{a.value}</dd></div>)}
        </dl>
      )}
      <div className="mt-auto">
        <ApproxPrice price={i.price} currency={i.currency} unit={i.unit} lang={lang} dict={dict} />
        {converted && i.price != null && i.currency && <InDisplay amount={i.price} currency={i.currency} lang={lang} dict={dict} />}
        <Link href={`${href}#ask`} className="mt-3 block border border-brand px-3 py-2 text-center text-sm text-brand hover:bg-brand hover:text-white">{x.ask}</Link>
      </div>
    </article>
  );
}

/** Says honestly what the results are: the corrected request, goods outside the filters, similar goods, or just the catalog; with a button to post the request. */
export function SearchNote({ lang, dict, q, fixed, match }: { lang: Locale; dict: Dictionary; q: string; fixed: string | null | undefined; match: ItemMatch }) {
  const n = dict.searchNote;
  if (match === "exact" && !fixed) return null;
  const asked = match === "any" ? q : fixed ?? q;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-line bg-tile-light px-4 py-3 text-sm" data-testid="search-note" data-match={match}>
      <p>{fixed && match !== "any" && <>{n.fixed.replace("{q}", fixed)} </>}{match !== "exact" && n[match].replace("{q}", asked)}</p>
      {match !== "exact" && <Link href={`/${lang}/rfq/new?${new URLSearchParams({ title: q })}`} rel="nofollow" className="border border-brand px-3 py-1.5 text-brand hover:bg-brand hover:text-white">{n.ask.replace("{q}", q)}</Link>}
    </div>
  );
}

/** Goods of the producer directory under the sellers' offers in the catalog. */
export function ItemsSection({ lang, dict, tree, items, total, page, perPage, pageHref, converted }: { lang: Locale; dict: Dictionary; tree: GoodsTree; items: ItemTile[]; total: number; page: number; perPage: number; pageHref: (n: number) => string; converted?: boolean }) {
  const x = dict.producerItems;
  const pages = Math.ceil(total / perPage);
  return (
    <section id="producer-goods" className="mt-12" data-testid="producer-items">
      <h2 className="text-[26px] leading-tight text-black">{x.title} <span className="text-base text-muted">{formatNumber(total, lang)}</span></h2>
      <p className="mb-5 mt-2 max-w-4xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{x.note}</p>
      <TileGrid>{items.map((i) => <ItemCard key={i.id} i={i} tree={tree} lang={lang} dict={dict} converted={converted} />)}</TileGrid>
      {pages > 1 && (
        <nav className="mt-6 flex flex-wrap items-center gap-2 text-sm" aria-label={dict.producers.pages} data-testid="items-pager">
          {page > 1 && <Link href={pageHref(page - 1)} rel="nofollow" className="border border-line px-3 py-1.5 hover:border-brand">←</Link>}
          <span className="px-2 text-muted">{page} / {formatNumber(pages, lang)}</span>
          {page < pages && <Link href={pageHref(page + 1)} rel="nofollow" className="border border-line px-3 py-1.5 hover:border-brand">→</Link>}
        </nav>
      )}
    </section>
  );
}
