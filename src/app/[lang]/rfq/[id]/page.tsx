import { ExampleBadge, ExampleNote } from "@/components/site/example";
import { urlKey } from "@/lib/slug";
import { isCuid } from "@/lib/slug";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { awardBid, closeRfq, withdrawBid } from "@/app/actions/rfq";
import { BidForm } from "@/components/rfq-forms";
import { VerifiedBadge } from "@/components/cards";
import { getCurrentUser } from "@/lib/auth";
import { ContactButton } from "@/components/contact-button";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { formOptions, isSeller } from "@/lib/seller";
import { bidItems, bidValue, deliveryOptions, isOpenForBids, landed, rankBids } from "@/lib/tender";
import { site } from "@/config/site";
import { toggleLotFavorite, askLotQuestion, answerLotQuestion } from "@/app/actions/lots";
import { currentPrice, daysLeft, getLotFavoriteIds, getLots, isArchived, parseDocs } from "@/lib/lots";
import { LotTable } from "@/components/site/lot-table";
import { flag } from "@/components/site/blocks";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbLd, demandLd } from "@/lib/structured-data";

export async function generateMetadata({ params }: PageProps<"/[lang]/rfq/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, r] = await Promise.all([getDictionary(lang), db.rfq.findUnique({ where: isCuid(id) ? { id } : { slug: id }, include: { buyer: { select: { demo: true } } } })]);
  if (!r || r.status === "DRAFT") return { robots: { index: false } };
  const fill = (s: string) =>
    s.replaceAll("{title}", r.title).replaceAll("{qty}", formatNumber(r.quantity, lang)).replaceAll("{unit}", (dict.lot.units as Record<string, string>)[r.unit] ?? r.unit).replaceAll("{dest}", `${r.destination}, ${countryName(r.destCountry, lang)}`)
      .replaceAll("{closes}", new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(r.closesAt));
  // Closed tenders stay reachable for participants but leave the index.
  return pageMeta({ lang, path: `/rfq/${urlKey(r)}`, title: fill(dict.seo.tender.title), description: fill(dict.seo.tender.description), noindex: r.status !== "OPEN" || r.buyer.demo });
}

export default function RfqDetailPage({ params, searchParams }: PageProps<"/[lang]/rfq/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-tile-light" />}>
      <RfqDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function RfqDetail({ params, searchParams }: { params: PageProps<"/[lang]/rfq/[id]">["params"]; searchParams: PageProps<"/[lang]/rfq/[id]">["searchParams"] }) {
  const { lang, id } = await params;
  const sp = await searchParams;
  if (!hasLocale(lang)) notFound();
  const [dict, user, rates, r] = await Promise.all([
    getDictionary(lang),
    getCurrentUser(),
    getRates(),
    db.rfq.findUnique({
      where: isCuid(id) ? { id } : { slug: id },
      include: {
        buyer: true, category: true, product: true, deals: { where: { status: { not: "CANCELLED" } } },
        bids: { include: { supplier: true }, orderBy: { createdAt: "asc" } },
        items: { orderBy: { sort: "asc" } },
        questions: { include: { company: true }, orderBy: { createdAt: "asc" } },
      },
    }),
  ]);
  if (!r) notFound();
  const [favs, similar] = await Promise.all([
    getLotFavoriteIds(),
    getLots({ categorySlug: r.category?.slug, excludeId: r.id, take: 5 }, rates),
  ]);
  const isFav = favs.has(r.id);
  const company = user?.memberships[0]?.company;
  const isBuyer = company?.id === r.buyerId;
  const p = dict.rfqPage;
  const f = dict.rfqForm;
  const open = isOpenForBids(r);
  const cur = r.currency;
  const qty = Number(r.quantity);
  const selling = r.direction === "SELL";
  const ranked = rankBids(
    r.bids.filter((b) => b.status !== "WITHDRAWN").map((b) => ({ b, cost: landed(b, cur, rates), v: bidValue(b, r, rates) })),
    r.direction,
  );
  const myBid = company ? r.bids.find((b) => b.supplierId === company.id) : undefined;
  const myRank = myBid ? ranked.findIndex((x) => x.b.id === myBid.id) + 1 : 0;
  const canBid = !!company && (selling || isSeller(company.type)) && !isBuyer && open;
  const myDeals = r.deals.filter((d) => isBuyer || d.sellerId === company?.id || d.buyerId === company?.id);
  const best = ranked[0];

  const l = dict.lots;
  const now = new Date();
  const archived = isArchived(r, now);
  const left = daysLeft(r.closesAt, now);
  const cp = currentPrice(r, rates);
  const docs = parseDocs(r.docs);
  const items = r.items;
  const back = `/${lang}/rfq/${urlKey(r)}`;
  const dt = new Intl.DateTimeFormat(lang, { dateStyle: "medium" });
  const dtt = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
  const types = [dict.rfq.format[r.format], r.oneOff && l.oneOff, r.hot && l.hot, archived && l.archived].filter(Boolean).join(", ");
  const statusText = open ? l.accepting : dict.rfq.status[r.status === "OPEN" ? "CLOSED" : r.status];
  const row = (k: string, v: React.ReactNode, testid?: string) => (
    <div className="grid grid-cols-[40%_minmax(0,1fr)] gap-3 border-b sm:grid-cols-[180px_1fr] sm:gap-4 border-line py-2.5 last:border-0" data-testid={testid}>
      <dt className="text-muted">{k}</dt>
      <dd>{v}</dd>
    </div>
  );

  return (
    <div className="space-y-10">
      {r.status === "OPEN" && !r.buyer.demo && <JsonLd data={demandLd(r, lang, r.buyer.name)} />}
      <JsonLd data={breadcrumbLd([{ name: dict.supplier.home, url: `/${lang}` }, { name: l.title, url: `/${lang}/rfq` }, { name: r.title, url: back }])} />
      <nav className="text-sm text-muted">
        <Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / <Link href={`/${lang}/rfq`} className="hover:underline">{l.title}</Link> / {r.title}
      </nav>
      <ExampleNote of={r.buyer} dict={dict} />
      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div>
          <h1 className="text-[28px] leading-tight text-black sm:text-[32px]">
            {r.hot && !archived && <img src="/img/fire.png" alt={l.hot} title={l.hot} className="me-2 inline h-7 w-7 align-[-4px]" />}
            {r.title}
          </h1>
          <h2 className="mb-2 mt-8 text-xl text-navy">{l.info}</h2>
          <dl className="text-sm" data-testid="lot-info">
            {row(l.positions, <>{items.length || 1} {items.length > 0 && <a href="#items" className="dash-link ms-2 text-xs text-brand">{l.show}</a>}</>)}
            {row(l.type, types, "lot-type")}
            {row(f.direction, f.directions[r.direction], "lot-direction")}
            {row(l.status, <span className={open ? "font-medium text-emerald-700" : "text-muted"}>{statusText}</span>)}
            {row(dict.rfq.quantity, <>{formatNumber(r.quantity, lang)} {r.unit}</>)}
            {row(l.startPrice, r.targetPrice ? `${formatMoney(r.targetPrice, cur, lang)} / ${r.unit}` : "—")}
            {row(l.cols.current, r.format === "OPEN_AUCTION"
              ? <><b>{cp.price != null ? `${formatMoney(cp.price, cur, lang)} / ${r.unit}` : "—"}</b>{r.priceStep && <span className="ms-2 text-xs text-muted">{l.priceStep.replace("{s}", formatMoney(r.priceStep, cur, lang))}</span>}</>
              : <span className="text-muted">{l.sealed}: {r.bids.filter((b) => b.status !== "WITHDRAWN").length}</span>, "lot-current")}
            {row(dict.rfq.destination, <>{flag(r.destCountry)} {r.destination}, {countryName(r.destCountry, lang)}</>)}
            {row("Incoterms", r.incoterms.length ? r.incoterms.join(", ") : p.anyTerms)}
            {r.paymentMethod && row(l.payment, dict.cart.paymentMethods[r.paymentMethod as keyof typeof dict.cart.paymentMethods] ?? r.paymentMethod)}
            {r.deliveryBy && row(l.delivery, l.deliveryBy[r.deliveryBy as keyof typeof l.deliveryBy] ?? r.deliveryBy)}
            {row(l.published, dt.format(r.createdAt))}
            {row(l.ends, <>{dtt.format(r.closesAt)}{!archived && <span className="ms-2 text-muted">({l.leftDays.replace("{n}", String(left))})</span>}</>)}
            {row(l.customer, <><Link href={`/${lang}/companies/${urlKey(r.buyer)}`} className="text-brand hover:underline">{r.buyer.name}</Link> {r.buyer.verified && <VerifiedBadge label={dict.catalog.verified} />}{r.verifiedOnly && <span className="ms-2 text-xs text-muted">· {p.verifiedOnly}</span>}</>)}
            {r.category && row(f.category, <Link href={`/${lang}/rfq?cat=${r.category.slug}`} className="text-brand hover:underline">{t(r.category.name, lang)}</Link>)}
            {r.product && row(p.fromProduct, <Link className="text-brand hover:underline" href={`/${lang}/products/${r.product.slug}`}>{t(r.product.name, lang)}</Link>)}
            {docs.length > 0 && row(l.docs, <ul className="space-y-1" data-testid="lot-docs">{docs.map((d) => <li key={d.url}><a href={d.url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand underline">📄 {d.title}</a></li>)}</ul>)}
            {r.requirements && row(l.requirements, <p className="whitespace-pre-line">{r.requirements}</p>)}
            {r.description && row(l.comments, <p className="whitespace-pre-line">{r.description}</p>)}
          </dl>
        </div>

        <aside className="h-fit space-y-4 border border-navy bg-tile-light p-6" data-testid="lot-price-box">
          <div className="text-xs font-bold tracking-wide text-muted">{l.currentPrice}</div>
          <div className="text-[32px] font-bold leading-none text-navy">
            {r.format === "OPEN_AUCTION" ? (cp.price != null ? formatMoney(cp.price, cur, lang) : "—") : <span className="text-lg font-normal text-muted">{l.sealed}</span>}
            {r.format === "OPEN_AUCTION" && cp.price != null && <span className="text-sm font-normal text-muted"> / {r.unit}</span>}
          </div>
          <div className={`text-sm ${!archived && left <= 2 ? "font-semibold text-ymyred" : "text-muted"}`}>{archived ? statusText : l.leftDays.replace("{n}", String(left))}</div>
          {open && !isBuyer && <a href="#bid" className="block bg-brand px-6 py-3 text-center text-white hover:bg-[#003eff]">{l.offer}</a>}
          <form action={toggleLotFavorite}>
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="rfqId" value={r.id} />
            <input type="hidden" name="back" value={back} />
            <button className="flex w-full items-center justify-center gap-2 border border-line bg-white px-4 py-2.5 text-sm text-navy hover:border-navy" data-testid="lot-fav">
              <img src={isFav ? "/img/favoriteActive.svg" : "/img/favorite.svg"} alt="" className="h-4 w-4" /> {isFav ? l.unfav : l.fav}
            </button>
          </form>
          <a href="#questions" className="block border border-line bg-white px-4 py-2.5 text-center text-sm text-navy hover:border-navy">{l.question}</a>
          {!isBuyer ? <ContactButton lang={lang} dict={dict} to={r.buyer.id} subject={r.title} contextType="RFQ" contextId={r.id} label={dict.bx.chat.writeBuyer} signedIn={!!user} compact /> : null}
          <Link href={r.category ? `/${lang}/rfq?cat=${r.category.slug}` : `/${lang}/rfq`} className="dash-link block text-center text-sm text-brand">{l.similarSearch}</Link>
          {isBuyer && r.status === "OPEN" && (
            <form action={closeRfq} className="flex flex-wrap justify-center gap-3 border-t border-line pt-4 text-sm">
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="rfqId" value={r.id} />
              <button className="border border-line bg-white px-3 py-1.5 hover:border-navy">{p.closeNow}</button>
              <button name="cancel" value="1" className="px-3 py-1.5 text-ymyred hover:underline">{p.cancel}</button>
            </form>
          )}
          {myDeals.map((d) => (
            <Link key={d.id} href={`/${lang}/deals/${d.id}`} className="block bg-emerald-700 px-4 py-2.5 text-center font-semibold text-white">{p.deal} →</Link>
          ))}
        </aside>
      </div>

      {items.length > 0 && (
        <section id="items" data-testid="lot-items">
          <h2 className="mb-4 text-xl text-navy">{l.positions}: {items.length}</h2>
          <div className="space-y-3">
            {items.map((it, i) => (
              <div key={it.id} className="border border-line bg-white p-4 text-sm">
                <div className="mb-2 font-medium text-navy">{l.position.replace("{n}", String(i + 1))}. {it.name}</div>
                <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[140px_1fr]">
                  <dt className="text-muted">{l.qty}</dt><dd>{formatNumber(it.quantity, lang)} {it.unit}</dd>
                  {it.description && <><dt className="text-muted">{l.description}</dt><dd className="whitespace-pre-line">{it.description}</dd></>}
                </dl>
              </div>
            ))}
          </div>
        </section>
      )}

      <div id="bid" className="scroll-mt-4">
      {isBuyer ? (
        <section className="border border-line bg-white p-6">
          <h2 className="font-semibold">{p.compare}</h2>
          {sp.err === "remainder" && <p role="alert" className="mt-2 rounded bg-red-50 p-3 text-sm text-red-800" data-testid="award-error">{dict.launch.remainder}</p>}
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
                  {ranked.map(({ b, cost, v }, i) => (
                    <tr key={b.id} className={`border-t border-slate-100 align-top ${i === 0 ? "bg-emerald-50/50" : ""}`}>
                      <td className="py-3 font-semibold">{i + 1}</td>
                      <td className="py-3">
                        <Link href={`/${lang}/companies/${urlKey(b.supplier)}`} className="font-medium hover:underline">{b.supplier.name}</Link>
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
                      <td className="py-3 text-end font-semibold">{formatMoney(selling ? v.goods : v.perUnit, cur, lang)}</td>
                      <td className="py-3 text-end" data-testid="bid-total">
                        {formatMoney(v.total, cur, lang)}
                        {!v.full && <div className="text-xs text-amber-700">{p.partOfLot.replace("{p}", String(Math.round(v.coverage * 100)))}</div>}
                        {!selling && !v.complete && <div className="text-xs text-amber-700">{p.incomplete}</div>}
                      </td>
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
        <section className="border border-line bg-white p-6">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-semibold">{myBid ? p.yourOffer : p.makeOffer}</h2>
            <div className="text-sm text-slate-600">
              {dict.rfq.bids}: {ranked.length}
              {r.format === "OPEN_AUCTION" && best && <> · {p.bestNow}: <b>{formatMoney(selling ? best.v.goods : best.v.perUnit, cur, lang)}</b></>}
              {r.format === "OPEN_AUCTION" && myRank > 0 && <> · {p.yourRank}: <b>{myRank}</b></>}
            </div>
          </div>
          {r.format !== "OPEN_AUCTION" && <p className="mb-4 text-xs text-slate-500">{p.sealedHint}</p>}
          {myBid && myBid.status !== "ACTIVE" && <p className="mb-4 text-sm font-medium">{p.bidStatus[myBid.status]}</p>}
          {!open && <p className="text-sm text-slate-500">{p.closedNote}</p>}
          {!company && open && <Link href={`/${lang}/login`} className="text-blue-700">{p.signInToBid}</Link>}
          {canBid && (
            <BidFormBlock
              lang={lang} rfqId={r.id} dict={dict} company={company} rfqCurrency={cur} myBid={myBid}
              lot={{
                quantity: String(r.quantity), unit: r.unit, partial: r.format !== "OPEN_AUCTION", selling,
                items: items.map((it) => ({ id: it.id, name: it.name, quantity: String(it.quantity), unit: it.unit })),
              }}
            />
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

      <section id="questions" className="scroll-mt-4" data-testid="lot-questions">
        <h2 className="mb-4 text-xl text-navy">{l.questions}</h2>
        {sp.q === "sent" && <p className="mb-4 border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{l.sent}</p>}
        {r.questions.length === 0 ? (
          <p className="mb-4 text-sm text-muted">{l.noQuestions}</p>
        ) : (
          <div className="mb-6 space-y-3">
            {r.questions.map((q) => (
              <div key={q.id} className="border border-line bg-white p-4 text-sm" data-testid="lot-question">
                <div className="text-xs text-muted">{q.company.name} · {dt.format(q.createdAt)}</div>
                <p className="mt-1 whitespace-pre-line">{q.text}</p>
                {q.answer ? (
                  <div className="mt-3 border-s-4 border-brand bg-tile-light px-3 py-2">
                    <div className="text-xs font-medium text-navy">{l.customerAnswer}</div>
                    <p className="whitespace-pre-line">{q.answer}</p>
                  </div>
                ) : isBuyer ? (
                  <form action={answerLotQuestion} className="mt-3 flex flex-wrap gap-2">
                    <input type="hidden" name="lang" value={lang} />
                    <input type="hidden" name="questionId" value={q.id} />
                    <input name="answer" required placeholder={l.answerPh} className="min-w-64 flex-1 border border-blue-300 bg-[#EDEFF4] px-3 py-2" />
                    <button className="bg-brand px-5 py-2 text-white">{l.answer}</button>
                  </form>
                ) : (
                  <div className="mt-2 text-xs text-muted">{l.awaiting}</div>
                )}
              </div>
            ))}
          </div>
        )}
        {!isBuyer && (company ? (
          <form action={askLotQuestion} className="max-w-2xl space-y-3 border border-line bg-tile-light/50 p-5" data-testid="ask-form">
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="rfqId" value={r.id} />
            <div className="font-medium">{l.ask}</div>
            <textarea name="text" required minLength={3} rows={3} placeholder={l.askPh} className="w-full border border-blue-300 bg-white px-3 py-2 text-sm" />
            <button className="bg-brand px-6 py-2.5 text-white">{l.send}</button>
          </form>
        ) : (
          <Link href={`/${lang}/login?next=${encodeURIComponent(back)}`} className="text-sm text-brand underline">{l.signInToAsk}</Link>
        ))}
      </section>

      {similar.length > 0 && (
        <section data-testid="similar-lots">
          <h2 className="mb-4 text-xl text-navy">{l.similar}</h2>
          <LotTable lots={similar} lang={lang} dict={dict} favs={favs} path={`/${lang}/rfq`} query={r.category ? { cat: r.category.slug } : {}} back={back} />
        </section>
      )}
    </div>
  );
}

async function BidFormBlock({
  lang, rfqId, dict, company, rfqCurrency, myBid, lot,
}: {
  lot: Parameters<typeof BidForm>[0]["lot"];
  lang: Parameters<typeof formOptions>[0];
  rfqId: string;
  dict: Awaited<ReturnType<typeof getDictionary>>;
  company: { country: string };
  rfqCurrency: string;
  myBid?: { quantity: unknown; items: Parameters<typeof bidItems>[0]; unitPrice: unknown; currency: string; incoterm: string; leadTimeDays: number; paymentTerms: string; originCountry: string | null; note: string | null; deliveryOptions: Parameters<typeof deliveryOptions>[0] };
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
      lot={lot}
      initial={{
        unitPrice: myBid ? String(myBid.unitPrice) : "",
        quantity: myBid?.quantity != null ? String(myBid.quantity) : "",
        items: Object.fromEntries(bidItems(myBid?.items ?? null).map((i) => [i.itemId, { price: String(i.price), quantity: String(i.quantity) }])),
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
