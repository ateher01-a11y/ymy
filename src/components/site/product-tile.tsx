import { ExampleBadge } from "@/components/site/example";
import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { Suspense } from "react";
import { LandedLine, LotLine, ShipFrom, unitLabel } from "@/components/site/landed";
import type { Lot } from "@/lib/lot";
import type { Sheet } from "@/lib/landed-cost";
import type { Duty } from "@/lib/duties";
import type { Estimate } from "@/lib/delivery";
import { CapacityLine } from "@/components/site/production";
import { WorldBadge } from "@/components/site/world-price";
import { InDisplay } from "@/components/site/fx";
import type { Prisma } from "@prisma/client";
import { t, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { addToCart, toggleFavorite } from "@/app/actions/cart";
import { SAFE_DEAL_LIVE } from "@/config/payments";
import { applyPromo, promoActive, tierFor } from "@/lib/pricing";

type P = Prisma.ProductGetPayload<{ include: { company: true; category: true; priceTiers: true } }>;

/** Product card of the old YMY.ru: name and supplier on top, cart and favorite icons,
 *  picture, service icons, the best tier price, and every tier under "Prices by volume".
 *  `now`: the time promotions are judged at — given by prerendered pages, which may not read the clock. */
export function ProductTile({ p, lang, dict, fav = false, to, lot, query, now }: { p: P; lang: Locale; dict: Dictionary; fav?: boolean; to?: string | null; lot?: { l: Lot; e: Estimate | null; duty?: Duty | null; sheet?: Sheet | null } | null; query?: string; now?: Date }) {
  const c = dict.site.card;
  const href = `/${lang}/products/${p.slug}${query ? `?${query}` : ""}`;
  const tiers = [...p.priceTiers].sort((a, b) => Number(a.minQty) - Number(b.minQty));
  const best = tiers.reduce<(typeof tiers)[number] | undefined>((m, x) => (!m || Number(x.price) < Number(m.price) ? x : m), undefined);
  // Delivery on a tile is counted for the minimum order, so the goods are priced for the same quantity.
  const first = tierFor(tiers, Number(p.moq)) ?? best!;
  const fromQty = (q: unknown) => c.fromQty.replace("{n}", formatNumber(q as number, lang)).replace("{unit}", unitLabel(p.unit, dict));
  const image = p.images[0];
  const promo = promoActive(p, now);
  const hidden = (
    <>
      <input type="hidden" name="productId" value={p.id} />
      <input type="hidden" name="lang" value={lang} />
    </>
  );

  return (
    <article className="group relative flex w-[255px] shrink-0 flex-col border border-line bg-white p-4 transition hover:shadow-[0_4px_18px_rgba(53,67,105,0.18)]">
      <div className="relative pe-16">
        <h3 className="line-clamp-2 min-h-[40px] text-[15px] font-medium leading-5">
          <Link href={href} className="hover:text-brand">{t(p.name, lang)}</Link>
        </h3>
        <div className="mt-1 truncate text-xs text-muted">
          {c.supplier}: <Link href={`/${lang}/companies/${urlKey(p.company)}`} className="hover:text-brand">{p.company.name}</Link>
        </div>
        <div className="absolute end-0 top-0 flex gap-2">
          <form action={addToCart}>{hidden}{lot && <input type="hidden" name="quantity" value={lot.l.qty} />}<button title={c.toCart} aria-label={c.toCart}><img loading="lazy" src="/img/cart2.svg" alt="" className="h-6 w-6" /></button></form>
          <form action={toggleFavorite}>{hidden}<button title={c.toFavorites} aria-label={c.toFavorites} aria-pressed={fav}><img loading="lazy" src={fav ? "/img/favoriteActive.svg" : "/img/favorite.svg"} alt="" className="h-6 w-6" /></button></form>
        </div>
      </div>
      <Link href={href} aria-label={image ? undefined : t(p.name, lang)} className="relative my-3 flex h-[150px] items-center justify-center bg-white">
        <ExampleBadge of={p.company} dict={dict} className="absolute bottom-0 start-0 z-[1]" />
        {promo && <span className="absolute start-0 top-0 z-[1] bg-ymyred px-2 py-0.5 text-sm font-bold text-white">−{p.promoPercent}%</span>}
        {image ? (
          <img src={image} alt={t(p.name, lang)} loading="lazy" className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-tile-light text-6xl">{p.category.icon ?? "📦"}</span>
        )}
      </Link>
      <div className="flex gap-1.5">
        {p.company.verified && <img loading="lazy" src="/img/catico4.png" alt={c.verified} title={c.verified} className="h-6 w-6" />}
        {SAFE_DEAL_LIVE && <img loading="lazy" src="/img/catico1.svg" alt={c.safeDeal} title={c.safeDeal} className="h-6 w-6" />}
        <img loading="lazy" src="/img/catico2.svg" alt={c.delivery} title={c.delivery} className="h-6 w-6" />
        {p.certificates.length > 0 && <img loading="lazy" src="/img/catico3.svg" alt={c.certified} title={c.certified} className="h-6 w-6" />}
      </div>
      {best && (
        <div className="relative mt-3">
          <div className="text-[22px] font-bold text-black">
            {formatMoney(applyPromo(Number(best.price), p, now), p.currency, lang)} <span className="text-sm font-normal text-muted">/ {unitLabel(p.unit, dict)}</span>
            {promo && <span className="ms-2 text-sm font-normal text-slate-400 line-through">{formatMoney(best.price, p.currency, lang)}</span>}
          </div>
          <Suspense fallback={null}><InDisplay amount={applyPromo(Number(best.price), p, now)} currency={p.currency} lang={lang} dict={dict} className="block text-xs" /></Suspense>
          <div className="text-xs text-muted">
            {fromQty(best.minQty)} <span className="ms-1 text-slate-400">{best.incoterm}</span>
          </div>
          <ShipFrom p={p} lang={lang} dict={dict} className="mt-1 leading-4" />
          <CapacityLine p={p} lang={lang} dict={dict} />
          <Suspense fallback={null}><WorldBadge p={p} price={applyPromo(Number(best.price), p, now)} lang={lang} dict={dict} /></Suspense>
          {lot ? (
            <LotLine p={p} lot={lot.l} e={lot.e} duty={lot.duty} sheet={lot.sheet} lang={lang} dict={dict} />
          ) : (
            <Suspense fallback={null}>
              <LandedLine p={p} price={applyPromo(Number(first.price), p, now)} incoterm={first.incoterm} lang={lang} dict={dict} to={to} />
            </Suspense>
          )}
          {tiers.length > 1 && (
            <details className="mt-2 text-xs" data-testid="tiers">
              <summary className="cursor-pointer text-brand hover:underline">{dict.launch.tiers}</summary>
              {tiers.map((x) => (
                <div key={x.id} className="mt-1.5">
                  <b>{formatMoney(applyPromo(Number(x.price), p, now), p.currency, lang)}</b> <span className="text-muted">/ {unitLabel(p.unit, dict)} · {fromQty(x.minQty)} · {x.incoterm}</span>
                </div>
              ))}
            </details>
          )}
        </div>
      )}
    </article>
  );
}

export function TileRow({ children }: { children: React.ReactNode }) {
  return <div className="carousel -mx-1 flex gap-4 overflow-x-auto px-1 pb-4">{children}</div>;
}

export function TileGrid({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-4">{children}</div>;
}

/** Section title of the old site: big black heading with a dashed "Show all" link. */
export function Zagolovok({ title, href, linkLabel }: { title: string; href?: string; linkLabel?: string }) {
  return (
    <h2 className="mb-6 text-[30px] font-normal leading-tight text-black sm:text-[36px]">
      {title}
      {href && linkLabel && (
        <Link href={href} className="dash-link ms-4 align-middle text-xs text-brand">{linkLabel}</Link>
      )}
    </h2>
  );
}
