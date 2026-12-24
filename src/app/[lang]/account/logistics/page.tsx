import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { requireCompany } from "@/lib/seller";

export default async function MyLogisticsPage({ params }: PageProps<"/[lang]/account/logistics">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{dict.myLogistics.title}</h1>
        <Link href={`/${lang}/logistics/new`} className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">+ {dict.logistics.publish}</Link>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Mine lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Mine({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company } = await requireCompany(lang);
  const [offers, bookings] = await Promise.all([
    db.logisticsOffer.findMany({ where: { carrierId: company.id }, include: { _count: { select: { bookings: true } } }, orderBy: { createdAt: "desc" } }),
    db.spaceBooking.findMany({ where: { shipperId: company.id }, include: { offer: true }, orderBy: { createdAt: "desc" } }),
  ]);
  const m = dict.myLogistics;
  const row = "flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-3 last:border-0 hover:bg-slate-50";
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-lg border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 p-3 font-semibold">{m.offers}</h2>
        {offers.length === 0 && <p className="p-3 text-sm text-slate-500">{m.empty}</p>}
        {offers.map((o) => (
          <Link key={o.id} href={`/${lang}/logistics/${o.id}`} className={row}>
            <div>
              <div className="font-medium">{o.hot ? "🔥 " : ""}{o.origin} → {o.destination}</div>
              <div className="text-xs text-slate-500">{dict.logistics.mode[o.mode]} · {formatNumber(o.capacity, lang)} {o.capacityUnit} · {o._count.bookings} {m.requests}</div>
            </div>
            <span className="text-sm font-semibold">{formatMoney(o.price, o.currency, lang)}</span>
          </Link>
        ))}
      </section>
      <section className="rounded-lg border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 p-3 font-semibold">{m.bookings}</h2>
        {bookings.length === 0 && <p className="p-3 text-sm text-slate-500">{m.empty}</p>}
        {bookings.map((b) => (
          <Link key={b.id} href={`/${lang}/logistics/${b.offerId}`} className={row}>
            <div>
              <div className="font-medium">{b.offer.origin} → {b.offer.destination}</div>
              <div className="text-xs text-slate-500">{formatNumber(b.quantity, lang)} {b.offer.capacityUnit} · {formatMoney(b.price, b.offer.currency, lang)}</div>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{dict.offerPage.status[b.status]}</span>
          </Link>
        ))}
      </section>
    </div>
  );
}
