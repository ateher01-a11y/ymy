import { ExampleBadge } from "@/components/site/example";
import type { Metadata } from "next";
import { pageMeta, sentences } from "@/lib/seo";
import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { cancelBooking, decideBooking, toggleOffer } from "@/app/actions/logistics";
import { BookingForm } from "@/components/logistics-forms";
import { VerifiedBadge } from "@/components/cards";
import { getCurrentUser } from "@/lib/auth";
import { ContactButton } from "@/components/contact-button";
import { db } from "@/lib/db";
import { isOpenTrip } from "@/lib/trips";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbLd, freightOfferLd } from "@/lib/structured-data";

export async function generateMetadata({ params }: PageProps<"/[lang]/logistics/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, o] = await Promise.all([getDictionary(lang), db.logisticsOffer.findUnique({ where: { id }, include: { carrier: true } })]);
  if (!o || o.carrier.blocked) return { robots: { index: false } };
  const m = dict.seo.offer;
  const unit = (dict.lot.units as Record<string, string>)[o.capacityUnit] ?? o.capacityUnit;
  const v: Record<string, string> = {
    from: `${o.origin}, ${countryName(o.originCountry, lang)}`,
    to: `${o.destination}, ${countryName(o.destCountry, lang)}`,
    mode: (dict.logistics.mode as Record<string, string>)[o.mode]?.toLowerCase() ?? o.mode,
    price: formatMoney(o.price, o.currency, lang),
    unit,
    carrier: o.carrier.name,
    cap: formatNumber(o.capacity, lang),
    days: String(o.transitDays),
    date: o.departsAt ? new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(o.departsAt) : "",
  };
  const fill = (x: string) => x.replace(/\{(\w+)\}/g, (k, n: string) => v[n] ?? k);
  return pageMeta({
    lang,
    path: `/logistics/${o.id}`,
    title: fill(m.title),
    description: sentences([fill(m.lead), o.departsAt && fill(m.departs), m.tail]),
    noindex: !o.active,
    absoluteTitle: fill(m.title).length > 60,
  });
}

export default function OfferPage({ params, searchParams }: PageProps<"/[lang]/logistics/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
      <Offer params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const modeIcon: Record<string, string> = { SEA: "🚢", RAIL: "🚆", AIR: "✈️", ROAD: "🚚", MULTIMODAL: "🔀" };

async function Offer({ params, searchParams }: { params: PageProps<"/[lang]/logistics/[id]">["params"]; searchParams: PageProps<"/[lang]/logistics/[id]">["searchParams"] }) {
  const { lang, id } = await params;
  const err = (await searchParams).err;
  if (!hasLocale(lang)) notFound();
  const [dict, user, o] = await Promise.all([
    getDictionary(lang),
    getCurrentUser(),
    db.logisticsOffer.findUnique({ where: { id }, include: { carrier: true, bookings: { include: { shipper: true, deal: { include: { rfq: true } } }, orderBy: { createdAt: "desc" } } } }),
  ]);
  if (!o) notFound();
  const company = user?.memberships[0]?.company;
  const isCarrier = company?.id === o.carrierId;
  const t = dict.offerPage;
  const l = dict.logistics;
  const auction = !!o.auctionEndsAt;
  const live = o.bookings.filter((b) => b.status !== "DECLINED" && b.status !== "CANCELLED");
  const highest = auction && live.length ? Math.max(...live.map((b) => Number(b.price))) : null;
  const mine = company ? o.bookings.filter((b) => b.shipperId === company.id) : [];
  const deals = company && !isCarrier
    ? await db.deal.findMany({ where: { OR: [{ buyerId: company.id }, { sellerId: company.id }], status: { notIn: ["CLOSED", "CANCELLED"] } }, include: { rfq: true } })
    : [];
  const dt = (d: Date) => new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(d);

  return (
    <div className="space-y-6">
      <JsonLd data={[
        ...(isOpenTrip(o) && !o.carrier.blocked ? [freightOfferLd(o, lang, l.mode[o.mode])] : []),
        breadcrumbLd([{ name: dict.supplier.home, url: `/${lang}` }, { name: l.title, url: `/${lang}/logistics` }, { name: `${o.origin} → ${o.destination}`, url: `/${lang}/logistics/${o.id}` }]),
      ]} />
      <nav className="text-sm text-slate-500"><Link href={`/${lang}/logistics`} className="hover:underline">{l.title}</Link></nav>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <header className={`rounded-lg border bg-white p-6 ${o.hot ? "border-orange-300" : "border-slate-200"}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium">{modeIcon[o.mode]} {l.mode[o.mode]}</span>
              {o.hot && <span className="rounded bg-orange-100 px-1.5 py-0.5 font-semibold text-orange-700">🔥 {l.hot}</span>}
              {auction && <span className="rounded bg-purple-100 px-1.5 py-0.5 font-semibold text-purple-700">{l.auction}</span>}
              {!o.active && <span className="rounded bg-slate-100 px-1.5 py-0.5">{l.inactive}</span>}
            </div>
            <h1 className="mt-2 text-2xl font-bold">{o.origin} → {o.destination}</h1>
            <div className="text-sm text-slate-600">
              {countryName(o.originCountry, lang)} → {countryName(o.destCountry, lang)}
              {o.via.length > 0 && <> · {l.via} {o.via.join(", ")}</>}
            </div>
            <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-4">
              <div><dt className="text-slate-500">{l.departs}</dt><dd className="font-medium">{o.departsAt ? dt(o.departsAt) : "—"}</dd></div>
              <div><dt className="text-slate-500">{l.transit}</dt><dd className="font-medium">{o.transitDays} {dict.catalog.days}</dd></div>
              <div><dt className="text-slate-500">{l.capacity}</dt><dd className="font-medium">{formatNumber(o.capacity, lang)} {o.capacityUnit}</dd></div>
              <div><dt className="text-slate-500">{auction ? t.reserve : l.price}</dt><dd className="font-medium">{formatMoney(o.price, o.currency, lang)} / {o.capacityUnit}</dd></div>
              {auction && <div><dt className="text-slate-500">{t.highest}</dt><dd className="font-medium">{highest ? formatMoney(highest, o.currency, lang) : "—"}</dd></div>}
              {auction && <div><dt className="text-slate-500">{t.endsAt}</dt><dd className="font-medium">{dt(o.auctionEndsAt!)}</dd></div>}
            </dl>
          </header>

          {(!isOpenTrip(o) || err === "departed") && <p className="mb-4 rounded bg-amber-50 p-3 text-sm text-amber-900" data-testid="trip-closed">{dict.launch.departed}</p>}
          {err === "capacity" && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{t.noCapacity}</p>
          )}
          {isCarrier && (
            <section className="rounded-lg border border-slate-200 bg-white p-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">{t.requests}</h2>
                <form action={toggleOffer}>
                  <input type="hidden" name="lang" value={lang} />
                  <input type="hidden" name="offerId" value={o.id} />
                  <button className="text-sm text-slate-600 hover:underline">{o.active ? t.deactivate : t.activate}</button>
                </form>
              </div>
              {o.bookings.length === 0 ? <p className="text-sm text-slate-500">{t.noRequests}</p> : (
                <table className="w-full text-sm">
                  <tbody>
                    {[...o.bookings].sort((a, b) => Number(b.price) - Number(a.price)).map((b) => (
                      <tr key={b.id} className="border-t border-slate-100">
                        <td className="py-2">
                          <div className="font-medium">{b.shipper.name} {b.shipper.verified && <VerifiedBadge label={dict.catalog.verified} />}</div>
                          <div className="text-xs text-slate-500">{b.cargo}{b.deal?.rfq ? ` · ${b.deal.rfq.title}` : ""}</div>
                        </td>
                        <td className="py-2 text-end">{formatNumber(b.quantity, lang)} {o.capacityUnit}</td>
                        <td className="py-2 text-end">{formatMoney(b.price, o.currency, lang)}</td>
                        <td className="py-2 text-end font-medium">{formatMoney(Number(b.price) * Number(b.quantity), o.currency, lang)}</td>
                        <td className="py-2 text-end">
                          {b.status === "REQUESTED" ? (
                            <form action={decideBooking} className="flex justify-end gap-2">
                              <input type="hidden" name="lang" value={lang} />
                              <input type="hidden" name="bookingId" value={b.id} />
                              <button name="decision" value="confirm" className="rounded bg-emerald-700 px-2 py-1 text-xs font-semibold text-white">{t.confirm}</button>
                              <button name="decision" value="decline" className="rounded px-2 py-1 text-xs text-red-700 hover:bg-red-50">{t.decline}</button>
                            </form>
                          ) : (
                            <span className="inline-flex items-center gap-2 text-xs">
                              {t.status[b.status]}
                              {b.status === "CONFIRMED" && (
                                <form action={cancelBooking}>
                                  <input type="hidden" name="lang" value={lang} />
                                  <input type="hidden" name="bookingId" value={b.id} />
                                  <button className="rounded px-2 py-1 text-red-700 hover:bg-red-50">{t.cancelBooking}</button>
                                </form>
                              )}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
          {mine.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-6 text-sm">
              <h2 className="mb-2 font-semibold">{t.yourRequests}</h2>
              {mine.map((b) => (
                <div key={b.id} className="flex justify-between border-t border-slate-100 py-2">
                  <span>{formatNumber(b.quantity, lang)} {o.capacityUnit} · {formatMoney(b.price, o.currency, lang)}</span>
                  <span className="inline-flex items-center gap-2 font-medium">
                    {t.status[b.status]}
                    {(b.status === "REQUESTED" || b.status === "CONFIRMED") && (
                      <form action={cancelBooking}>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="bookingId" value={b.id} />
                        <button className="rounded px-2 py-1 text-xs font-normal text-red-700 hover:bg-red-50">{t.cancelBooking}</button>
                      </form>
                    )}
                  </span>
                </div>
              ))}
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm">
            <div className="text-xs uppercase text-slate-500">{t.carrier}</div>
            <div className="mt-1 font-semibold">{o.carrier.name} <ExampleBadge of={o.carrier} dict={dict} /> {o.carrier.verified && <VerifiedBadge label={dict.catalog.verified} />}</div>
            <div className="text-slate-600">{dict.auth.types[o.carrier.type]} · {countryName(o.carrier.country, lang)}</div>
            <Link href={`/${lang}/companies/${urlKey(o.carrier)}`} className="mt-2 inline-block text-blue-700">{dict.account.publicPage} →</Link>
            {!isCarrier && <div className="mt-3"><ContactButton lang={lang} dict={dict} to={o.carrier.id} subject={`${o.origin} → ${o.destination}`} contextType="OFFER" contextId={o.id} label={dict.bx.chat.writeCarrier} signedIn={!!user} compact /></div>}
          </div>
          {!isCarrier && isOpenTrip(o) && (
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="mb-3 font-semibold">{auction ? t.bid : t.book}</h2>
              {company ? (
                <BookingForm
                  lang={lang}
                  t={t}
                  errors={dict.logisticsForm.errors}
                  offerId={o.id}
                  unit={o.capacityUnit}
                  auction={auction}
                  reserve={String(highest ?? o.price)}
                  deals={deals.map((d) => ({ id: d.id, title: d.rfq?.title ?? d.id }))}
                />
              ) : (
                <Link href={`/${lang}/login`} className="text-sm text-blue-700">{t.signIn}</Link>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
