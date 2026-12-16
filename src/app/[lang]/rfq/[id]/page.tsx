import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { awardBid, closeRfq, withdrawBid } from "@/app/actions/rfq";
import { BidForm } from "@/components/rfq-forms";
import { VerifiedBadge } from "@/components/cards";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { formOptions, isSeller } from "@/lib/seller";
import { deliveryOptions, isOpenForBids, landed } from "@/lib/tender";
import { site } from "@/config/site";

export default function RfqDetailPage({ params }: PageProps<"/[lang]/rfq/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
      <RfqDetail params={params} />
    </Suspense>
  );
}

async function RfqDetail({ params }: { params: PageProps<"/[lang]/rfq/[id]">["params"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, user, rates, r] = await Promise.all([
    getDictionary(lang),
    getCurrentUser(),
    getRates(),
    db.rfq.findUnique({
      where: { id },
      include: { buyer: true, category: true, product: true, deal: true, bids: { include: { supplier: true }, orderBy: { createdAt: "asc" } } },
    }),
  ]);
  if (!r) notFound();
  const company = user?.memberships[0]?.company;
  const isBuyer = company?.id === r.buyerId;
  const p = dict.rfqPage;
  const f = dict.rfqForm;
  const open = isOpenForBids(r);
  const cur = r.currency;
  const qty = Number(r.quantity);
  const ranked = r.bids
    .filter((b) => b.status !== "WITHDRAWN")
    .map((b) => ({ b, cost: landed(b, cur, rates) }))
    .sort((a, b) => a.cost.perUnit - b.cost.perUnit);
  const myBid = company ? r.bids.find((b) => b.supplierId === company.id) : undefined;
  const myRank = myBid ? ranked.findIndex((x) => x.b.id === myBid.id) + 1 : 0;
  const canBid = !!company && isSeller(company.type) && !isBuyer && open;
  const best = ranked[0];

  return (
    <div className="space-y-6">
      <nav className="text-sm text-slate-500">
        <Link href={`/${lang}/rfq`} className="hover:underline">{dict.rfq.title}</Link>
      </nav>
      <header className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">{dict.rfq.format[r.format]}</span>
          <span className={`rounded px-1.5 py-0.5 font-medium ${open ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
            {open ? dict.rfq.status.OPEN : dict.rfq.status[r.status === "OPEN" ? "CLOSED" : r.status]}
          </span>
          {r.verifiedOnly && <span className="text-slate-500">{p.verifiedOnly}</span>}
        </div>
        <h1 className="mt-2 text-2xl font-bold">{r.title}</h1>
        <div className="mt-1 text-sm text-slate-600">
          {p.buyer}: {r.buyer.name} · {countryName(r.buyer.country, lang)} {r.buyer.verified && <VerifiedBadge label={dict.catalog.verified} />}
        </div>
        <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-slate-500">{dict.rfq.quantity}</dt><dd className="font-medium">{formatNumber(r.quantity, lang)} {r.unit}</dd></div>
          <div><dt className="text-slate-500">{dict.rfq.destination}</dt><dd className="font-medium">{r.destination}, {countryName(r.destCountry, lang)}</dd></div>
          <div><dt className="text-slate-500">{dict.rfq.target}</dt><dd className="font-medium">{r.targetPrice ? `${formatMoney(r.targetPrice, cur, lang)} / ${r.unit}` : "—"}</dd></div>
          <div><dt className="text-slate-500">{dict.rfq.closes}</dt><dd className="font-medium">{new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(r.closesAt)}</dd></div>
          <div><dt className="text-slate-500">Incoterms</dt><dd className="font-medium">{r.incoterms.length ? r.incoterms.join(", ") : p.anyTerms}</dd></div>
          {r.category && <div><dt className="text-slate-500">{f.category}</dt><dd className="font-medium">{t(r.category.name, lang)}</dd></div>}
          {r.product && <div><dt className="text-slate-500">{p.fromProduct}</dt><dd><Link className="text-blue-700" href={`/${lang}/products/${r.product.slug}`}>{t(r.product.name, lang)}</Link></dd></div>}
        </dl>
        {r.description && <p className="mt-4 whitespace-pre-line text-slate-700">{r.description}</p>}
        {isBuyer && r.status === "OPEN" && (
          <form action={closeRfq} className="mt-4 flex gap-3 text-sm">
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="rfqId" value={r.id} />
            <button className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50">{p.closeNow}</button>
            <button name="cancel" value="1" className="rounded px-3 py-1.5 text-red-700 hover:bg-red-50">{p.cancel}</button>
          </form>
        )}
        {r.deal && (isBuyer || r.deal.sellerId === company?.id) && (
          <Link href={`/${lang}/deals/${r.deal.id}`} className="mt-4 inline-block rounded-md bg-blue-700 px-4 py-2 font-semibold text-white">{p.deal} →</Link>
        )}
      </header>

      {isBuyer ? (
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="font-semibold">{p.compare}</h2>
          <p className="mb-4 text-xs text-slate-500">{p.compareHint}</p>
          {ranked.length === 0 ? (
            <p className="text-sm text-slate-500">{p.noOffers}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="text-xs text-slate-500">
                  <tr className="text-start">
                    <th className="py-2 text-start font-medium">#</th>
                    <th className="py-2 text-start font-medium">{p.supplier}</th>
                    <th className="py-2 text-end font-medium">{p.price}</th>
                    <th className="py-2 text-end font-medium">{p.deliveryCol}</th>
                    <th className="py-2 text-end font-medium">{p.landed}</th>
                    <th className="py-2 text-end font-medium">{p.total}</th>
                    <th className="py-2 text-end font-medium">{p.lead}</th>
                    <th className="py-2 text-start font-medium ps-4">{p.payment}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {ranked.map(({ b, cost }, i) => (
                    <tr key={b.id} className={`border-t border-slate-100 align-top ${i === 0 ? "bg-emerald-50/50" : ""}`}>
                      <td className="py-3 font-semibold">{i + 1}</td>
                      <td className="py-3">
                        <Link href={`/${lang}/companies/${b.supplier.id}`} className="font-medium hover:underline">{b.supplier.name}</Link>
                        {b.supplier.verified && <> <VerifiedBadge label={dict.catalog.verified} /></>}
                        <div className="text-xs text-slate-500">
                          {b.originCountry && countryName(b.originCountry, lang)} · {b.incoterm} · ★ {b.supplier.rating ? Number(b.supplier.rating).toFixed(1) : "—"}
                        </div>
                        {b.status !== "ACTIVE" && <div className="text-xs font-medium text-slate-600">{p.bidStatus[b.status]}</div>}
                      </td>
                      <td className="py-3 text-end">
                        {formatMoney(cost.goods, cur, lang)}
                        {b.currency !== cur && <div className="text-xs text-slate-500">{formatMoney(b.unitPrice, b.currency, lang)}</div>}
                      </td>
                      <td className="py-3 text-end">
                        {cost.option ? (
                          <>
                            {formatMoney(cost.freight, cur, lang)}
                            <div className="text-xs text-slate-500">{dict.logistics.mode[cost.option.mode as keyof typeof dict.logistics.mode]}{cost.option.days ? ` · ${cost.option.days} ${dict.catalog.days}` : ""}</div>
                          </>
                        ) : (
                          <span className={`text-xs ${cost.complete ? "text-slate-500" : "text-amber-700"}`}>{cost.complete ? p.carriageIncluded : p.notIncluded}</span>
                        )}
                      </td>
                      <td className="py-3 text-end font-semibold">{formatMoney(cost.perUnit, cur, lang)}</td>
                      <td className="py-3 text-end">{formatMoney(cost.perUnit * qty, cur, lang)}</td>
                      <td className="py-3 text-end">{b.leadTimeDays} {dict.catalog.days}</td>
                      <td className="py-3 ps-4 text-xs text-slate-600">
                        {b.paymentTerms}
                        {deliveryOptions(b.deliveryOptions).length > 1 && (
                          <ul className="mt-1 text-slate-500">
                            {deliveryOptions(b.deliveryOptions).map((o, j) => (
                              <li key={j}>{dict.logistics.mode[o.mode as keyof typeof dict.logistics.mode]}: {formatMoney(o.price, b.currency, lang)}{o.via ? ` · ${o.via}` : ""}</li>
                            ))}
                          </ul>
                        )}
                        {b.note && <div className="mt-1 italic">{b.note}</div>}
                      </td>
                      <td className="py-3 text-end">
                        {b.status === "ACTIVE" && ["OPEN", "CLOSED"].includes(r.status) && (
                          <form action={awardBid}>
                            <input type="hidden" name="lang" value={lang} />
                            <input type="hidden" name="bidId" value={b.id} />
                            <button className="whitespace-nowrap rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">{p.award}</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-semibold">{myBid ? p.yourOffer : p.makeOffer}</h2>
            <div className="text-sm text-slate-600">
              {dict.rfq.bids}: {ranked.length}
              {r.format === "OPEN_AUCTION" && best && <> · {p.bestNow}: <b>{formatMoney(best.cost.perUnit, cur, lang)}</b></>}
              {r.format === "OPEN_AUCTION" && myRank > 0 && <> · {p.yourRank}: <b>{myRank}</b></>}
            </div>
          </div>
          {r.format !== "OPEN_AUCTION" && <p className="mb-4 text-xs text-slate-500">{p.sealedHint}</p>}
          {myBid && myBid.status !== "ACTIVE" && <p className="mb-4 text-sm font-medium">{p.bidStatus[myBid.status]}</p>}
          {!open && <p className="text-sm text-slate-500">{p.closedNote}</p>}
          {!company && open && <Link href={`/${lang}/login`} className="text-blue-700">{p.signInToBid}</Link>}
          {canBid && (
            <BidFormBlock lang={lang} rfqId={r.id} dict={dict} company={company} rfqCurrency={cur} myBid={myBid} />
          )}
          {canBid && myBid?.status === "ACTIVE" && (
            <form action={withdrawBid} className="mt-3">
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="rfqId" value={r.id} />
              <button className="text-sm text-red-700 hover:underline">{p.withdraw}</button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}

async function BidFormBlock({
  lang, rfqId, dict, company, rfqCurrency, myBid,
}: {
  lang: Parameters<typeof formOptions>[0];
  rfqId: string;
  dict: Awaited<ReturnType<typeof getDictionary>>;
  company: { country: string };
  rfqCurrency: string;
  myBid?: { unitPrice: unknown; currency: string; incoterm: string; leadTimeDays: number; paymentTerms: string; originCountry: string | null; note: string | null; deliveryOptions: Parameters<typeof deliveryOptions>[0] };
}) {
  const { countries } = await formOptions(lang);
  return (
    <BidForm
      lang={lang}
      t={dict.rfqForm}
      modes={dict.logistics.mode}
      rfqId={rfqId}
      countries={countries}
      currencies={site.currencies}
      initial={{
        unitPrice: myBid ? String(myBid.unitPrice) : "",
        currency: myBid?.currency ?? rfqCurrency,
        incoterm: myBid?.incoterm ?? "FOB",
        leadTimeDays: myBid ? String(myBid.leadTimeDays) : "",
        paymentTerms: myBid?.paymentTerms ?? "",
        originCountry: myBid?.originCountry ?? company.country,
        note: myBid?.note ?? "",
        options: myBid
          ? deliveryOptions(myBid.deliveryOptions).map((o) => ({ mode: o.mode, price: String(o.price), days: o.days ? String(o.days) : "", via: o.via ?? "" }))
          : [],
      }}
    />
  );
}
