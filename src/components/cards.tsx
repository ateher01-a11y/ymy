import { ExampleBadge } from "@/components/site/example";
import { urlKey } from "@/lib/slug";
import type { Prisma } from "@prisma/client";
import type { Dictionary, Locale } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";

type ProductWithRelations = Prisma.ProductGetPayload<{ include: { company: true; category: true; priceTiers: true } }>;
type RfqWithRelations = Prisma.RfqGetPayload<{ include: { buyer: true; category: true; _count: { select: { bids: true } } } }>;
type OfferWithCarrier = Prisma.LogisticsOfferGetPayload<object> & { carrier: { name: string; demo?: boolean } };

const modeIcon: Record<string, string> = { SEA: "🚢", RAIL: "🚆", AIR: "✈️", ROAD: "🚚", MULTIMODAL: "🔀" };

function dateFmt(d: Date, lang: Locale) {
  return new Intl.DateTimeFormat(lang, { day: "numeric", month: "short" }).format(d);
}

export function VerifiedBadge({ label }: { label: string }) {
  return <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">✓ {label}</span>;
}

export function ProductCard({ p, lang, dict }: { p: ProductWithRelations; lang: Locale; dict: Dictionary }) {
  const lowest = p.priceTiers.reduce((min, tier) => (Number(tier.price) < Number(min.price) ? tier : min), p.priceTiers[0]);
  return (
    <article className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs text-slate-500">{t(p.category.name, lang)}</div>
      <h3 className="mt-1 font-semibold leading-snug"><a href={`/${lang}/products/${p.slug}`} className="hover:text-blue-700 hover:underline">{t(p.name, lang)}</a></h3>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <a href={`/${lang}/companies/${urlKey(p.company)}`} className="hover:text-blue-700 hover:underline">{p.company.name}</a>
        {p.company.verified && <VerifiedBadge label={dict.catalog.verified} />}
      </div>
      {lowest && (
        <div className="mt-3 text-lg font-bold text-slate-900">
          {dict.catalog.from} {formatMoney(lowest.price, p.currency, lang)}
          <span className="text-sm font-normal text-slate-500"> / {p.unit} · {lowest.incoterm}</span>
        </div>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
        <dt>{dict.catalog.moq}</dt>
        <dd className="text-right">{formatNumber(p.moq, lang)} {p.unit}</dd>
        <dt>{dict.catalog.origin}</dt>
        <dd className="text-right">{countryName(p.originCountry, lang)}</dd>
        {p.leadTimeDays != null && (
          <>
            <dt>{dict.catalog.lead}</dt>
            <dd className="text-right">{p.leadTimeDays} {dict.catalog.days}</dd>
          </>
        )}
        {p.stock != null && (
          <>
            <dt>{dict.catalog.stock}</dt>
            <dd className={`text-right ${Number(p.stock) > 0 ? "text-emerald-700" : "text-slate-400"}`}>
              {Number(p.stock) > 0 ? `${formatNumber(p.stock, lang)} ${p.unit}` : dict.catalog.outOfStock}
            </dd>
          </>
        )}
      </dl>
      <div className="mt-3 flex flex-wrap gap-1">
        {p.incoterms.map((i) => (
          <span key={i} className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600">{i}</span>
        ))}
      </div>
    </article>
  );
}

export function RfqCard({ r, lang, dict }: { r: RfqWithRelations; lang: Locale; dict: Dictionary }) {
  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="rounded bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">{dict.rfq.format[r.format]}</span>
        <span className="text-slate-500">{dict.rfq.closes}: {dateFmt(r.closesAt, lang)}</span>
      </div>
      <h3 className="mt-2 font-semibold leading-snug"><a href={`/${lang}/rfq/${urlKey(r)}`} className="hover:text-blue-700 hover:underline">{r.title}</a></h3>
      <div className="mt-1 text-xs text-slate-600">
        {r.buyer.name} · {countryName(r.buyer.country, lang)} <ExampleBadge of={r.buyer} dict={dict} className="ms-1" />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
        <dt>{dict.rfq.quantity}</dt>
        <dd className="text-right">{formatNumber(r.quantity, lang)} {r.unit}</dd>
        <dt>{dict.rfq.destination}</dt>
        <dd className="text-right">{r.destination}, {countryName(r.destCountry, lang)}</dd>
        {r.targetPrice && (
          <>
            <dt>{dict.rfq.target}</dt>
            <dd className="text-right">{formatMoney(r.targetPrice, r.currency, lang)} / {r.unit}</dd>
          </>
        )}
      </dl>
      <div className="mt-3 text-xs font-medium text-slate-700">{r._count.bids} {dict.rfq.bids}</div>
    </article>
  );
}

export function OfferCard({ o, lang, dict }: { o: OfferWithCarrier; lang: Locale; dict: Dictionary }) {
  return (
    <article className={`rounded-lg border bg-white p-4 shadow-sm ${o.hot ? "border-orange-300" : "border-slate-200"}`}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{modeIcon[o.mode]} {dict.logistics.mode[o.mode]}</span>
        {o.hot && <span className="rounded bg-orange-100 px-1.5 py-0.5 font-semibold text-orange-700">🔥 {dict.logistics.hot}</span>}
      </div>
      <h3 className="mt-2 font-semibold">
        <a href={`/${lang}/logistics/${o.id}`} className="hover:text-blue-700 hover:underline">{o.origin} → {o.destination}</a>
      </h3>
      <div className="text-xs text-slate-500">
        {countryName(o.originCountry, lang)} → {countryName(o.destCountry, lang)}
        {o.via.length > 0 && <> · {dict.logistics.via} {o.via.join(", ")}</>}
      </div>
      <div className="mt-1 text-xs text-slate-600">{o.carrier.name} <ExampleBadge of={o.carrier} dict={dict} className="ms-1" /></div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
        {o.departsAt && (
          <>
            <dt>{dict.logistics.departs}</dt>
            <dd className="text-right">{dateFmt(o.departsAt, lang)}</dd>
          </>
        )}
        <dt>{dict.logistics.transit}</dt>
        <dd className="text-right">{o.transitDays} {dict.catalog.days}</dd>
        <dt>{dict.logistics.capacity}</dt>
        <dd className="text-right">{formatNumber(o.capacity, lang)} {o.capacityUnit}</dd>
      </dl>
      <div className="mt-3 flex items-baseline justify-between">
        <span className="text-lg font-bold">{formatMoney(o.price, o.currency, lang)}</span>
        <span className="text-xs text-slate-500">{dict.logistics.per} {o.capacityUnit}</span>
      </div>
      {o.auctionEndsAt && (
        <div className="mt-2 text-xs font-medium text-orange-700">{dict.logistics.auctionUntil} {dateFmt(o.auctionEndsAt, lang)}</div>
      )}
    </article>
  );
}

export function SectionHeader({ title, href, linkLabel, hint }: { title: string; href?: string; linkLabel?: string; hint?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-xl font-bold">{title}</h2>
        {hint && <p className="text-sm text-slate-500">{hint}</p>}
      </div>
      {href && (
        <a href={href} className="text-sm font-medium text-blue-700 hover:underline">
          {linkLabel} →
        </a>
      )}
    </div>
  );
}

export function GridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-48 animate-pulse rounded-lg bg-slate-200" />
      ))}
    </div>
  );
}
