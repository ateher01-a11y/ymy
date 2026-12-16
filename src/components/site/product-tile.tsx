import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { t, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";

type P = Prisma.ProductGetPayload<{ include: { company: true; category: true; priceTiers: true } }>;

/** Product card of the old YMY.ru: name and supplier on top, cart and favorite icons,
 *  picture, service icons, the best tier price, and every tier in a hover popup. */
export function ProductTile({ p, lang, dict }: { p: P; lang: Locale; dict: Dictionary }) {
  const c = dict.site.card;
  const href = `/${lang}/products/${p.slug}`;
  const tiers = [...p.priceTiers].sort((a, b) => Number(a.minQty) - Number(b.minQty));
  const best = tiers.reduce<(typeof tiers)[number] | undefined>((m, x) => (!m || Number(x.price) < Number(m.price) ? x : m), undefined);
  const fromQty = (q: unknown) => c.fromQty.replace("{n}", formatNumber(q as number, lang)).replace("{unit}", p.unit);
  const image = p.images[0];

  return (
    <article className="group relative flex w-[255px] shrink-0 flex-col border border-line bg-white p-4 transition hover:shadow-[0_4px_18px_rgba(53,67,105,0.18)]">
      <div className="relative pe-16">
        <h3 className="line-clamp-2 min-h-[40px] text-[15px] font-medium leading-5">
          <Link href={href} className="hover:text-brand">{t(p.name, lang)}</Link>
        </h3>
        <div className="mt-1 truncate text-xs text-muted">
          {c.supplier}: <Link href={`/${lang}/companies/${p.company.id}`} className="hover:text-brand">{p.company.name}</Link>
        </div>
        <div className="absolute end-0 top-0 flex gap-2">
          <Link href={href} title={c.toCart}><img src="/img/cart2.svg" alt={c.toCart} className="h-6 w-6" /></Link>
          <Link href={href} title={c.toFavorites}><img src="/img/favorite.svg" alt={c.toFavorites} className="h-6 w-6" /></Link>
        </div>
      </div>
      <Link href={href} className="my-3 flex h-[150px] items-center justify-center bg-white">
        {image ? (
          <img src={image} alt="" className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-tile-light text-6xl">{p.category.icon ?? "📦"}</span>
        )}
      </Link>
      <div className="flex gap-1.5">
        {p.company.verified && <img src="/img/catico4.png" alt={c.verified} title={c.verified} className="h-6 w-6" />}
        <img src="/img/catico1.svg" alt={c.safeDeal} title={c.safeDeal} className="h-6 w-6" />
        <img src="/img/catico2.svg" alt={c.delivery} title={c.delivery} className="h-6 w-6" />
        {p.certificates.length > 0 && <img src="/img/catico3.svg" alt={c.certified} title={c.certified} className="h-6 w-6" />}
      </div>
      {best && (
        <div className="relative mt-3">
          <div className="text-[22px] font-bold text-black">
            {formatMoney(best.price, p.currency, lang)} <span className="text-sm font-normal text-muted">/ {p.unit}</span>
          </div>
          <div className="text-xs text-muted">
            {fromQty(best.minQty)} <span className="ms-1 text-slate-400">{best.incoterm}</span>
          </div>
          {tiers.length > 1 && (
            <div className="pointer-events-none absolute bottom-full start-0 z-10 mb-2 hidden w-full border border-line bg-white p-3 shadow-lg group-hover:block">
              {tiers.map((x) => (
                <div key={x.id} className="mb-2 last:mb-0">
                  <div className="font-bold">{formatMoney(x.price, p.currency, lang)} <span className="text-xs font-normal text-muted">/ {p.unit}</span></div>
                  <div className="text-[11px] text-muted">{fromQty(x.minQty)} · {x.incoterm}</div>
                </div>
              ))}
            </div>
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
