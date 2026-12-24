import { urlKey } from "@/lib/slug";
import { privateMeta } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { acceptDeal, addDocument, agreeProduction, advanceDeal, cancelDeal, decideChange, disputeDeal, postMessage, proposeCosts, resolveDispute, signContract, updateCosts, shipDelivery, acceptDelivery } from "@/app/actions/deal";
import { contractHash } from "@/lib/contract";
import { repeatOrder } from "@/app/actions/cart";
import { repeatRfq } from "@/app/actions/rfq";
import { ARBITRATION, COST_DEFAULTS, costSheet, isDutyLine } from "@/lib/landed-cost";
import { costContext } from "@/lib/landed-cost-server";
import { unitKg } from "@/lib/delivery";
import { CostSheetView, lineLabel } from "@/components/site/cost-sheet";
import { getDuty } from "@/lib/duties-server";
import { cancelPayment, confirmPayment, simulateProvider, startPayment } from "@/app/actions/payments";
import { PAY_ASSETS, QUOTE_MINUTES } from "@/lib/crypto-assets";
import { INSURER_CONNECTED } from "@/config/payments";
import { railsFor, sandboxFor } from "@/lib/payments/providers";
import { leaveReview } from "@/app/actions/trust";
import { db } from "@/lib/db";
import { canAdvance, canCancel, canDispute, costsEditable, costsProposable, dealTotal, FLOW, freightMissing, nextStatus } from "@/lib/deal";
import { bankFeesFor, insuranceFor, mergeServices } from "@/lib/trade-costs";
import { getSetting } from "@/lib/settings";
import { getRates } from "@/lib/queries";
import { getDictionary, hasLocale, t as tr } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { requireCompany } from "@/lib/seller";
import { addTracking } from "@/app/actions/tracking";
import { insureCargo } from "@/app/actions/insurance";
import { TRACKING, TRACK_MODES } from "@/lib/tracking";
import { DOCS } from "@/lib/trade-docs";
import { TrackingView } from "@/components/site/tracking";

export const generateMetadata = privateMeta((d) => d.deal.title);

/** Payment instructions in reading order (the database keeps JSON keys in its own order); unknown keys last. */
const INS_ORDER = ["asset", "network", "amount", "address", "account", "reference", "rate", "validUntil"];
const insRank = (k: string) => (INS_ORDER.includes(k) ? INS_ORDER.indexOf(k) : INS_ORDER.length);

export default function DealPage({ params, searchParams }: PageProps<"/[lang]/deals/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
      <Deal params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const card = "rounded-lg border border-slate-200 bg-white p-5";
const input = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
const DOC_KINDS = ["CONTRACT", "INVOICE", "PACKING_LIST", "BILL_OF_LADING", "CERTIFICATE", "CUSTOMS", "INSPECTION", "OTHER"] as const;

async function Deal({ params, searchParams }: { params: PageProps<"/[lang]/deals/[id]">["params"]; searchParams: PageProps<"/[lang]/deals/[id]">["searchParams"] }) {
  const { lang, id } = await params;
  const err = String((await searchParams).err ?? "");
  if (!hasLocale(lang)) notFound();
  const [dict, { company }] = await Promise.all([getDictionary(lang), requireCompany(lang)]);
  const d = await db.deal.findUnique({
    where: { id },
    include: {
      buyer: true,
      seller: true,
      rfq: true,
      bookings: { include: { offer: { include: { carrier: true } } } },
      payments: { orderBy: { createdAt: "asc" } },
      documents: { include: { company: true }, orderBy: { createdAt: "asc" } },
      messages: { include: { user: true, company: true }, orderBy: { createdAt: "asc" } },
      events: { include: { user: true }, orderBy: { createdAt: "desc" } },
      reviews: true,
      items: { include: { product: { select: { slug: true, stock: true, leadTimeDays: true, hsCode: true, cargoClass: true, unit: true, unitWeightKg: true } } } },
      changes: { where: { status: "PENDING" }, orderBy: { createdAt: "desc" } },
      shipments: { orderBy: { seq: "asc" } },
      tracking: { orderBy: { createdAt: "desc" } },
      policies: { orderBy: { createdAt: "desc" } },
      freightTenders: { include: { _count: { select: { bids: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  const [rates, bankJson, cc] = await Promise.all([getRates(), getSetting("bankServices"), costContext()]);
  if (!d || (d.buyerId !== company.id && d.sellerId !== company.id)) notFound();
  // Waiting for the buyer's manager: the seller does not see the order yet.
  if (d.approval && d.sellerId === company.id && d.buyerId !== company.id) notFound();
  const t = dict.deal;
  const side = d.buyerId === company.id ? "buyer" : "seller";
  const total = dealTotal(d);
  const PAID = ["CONFIRMED", "HELD", "RELEASED"];
  const paid = d.payments.filter((p) => PAID.includes(p.status)).reduce((s, p) => s + Number(p.amount), 0);
  const pending = d.payments.filter((p) => p.status === "PENDING").reduce((s, p) => s + Number(p.amount), 0);
  const payable = Math.max(total - paid - pending, 0);
  const held = d.payments.filter((p) => p.status === "HELD").reduce((s, p) => s + Number(p.amount), 0);
  const rails = railsFor(d).map((r) => ({ id: r.id, sandbox: r.sandbox }));
  const next = nextStatus(d.status);
  const stage = FLOW.indexOf(d.status === "DISPUTE" ? "PAYMENT" : d.status);
  const x = dict.dealX;
  const bx = dict.bx;
  const noFreight = freightMissing(d);
  // Quantities the stock does not cover: only the seller agrees to make them.
  const shortage = d.status === "NEGOTIATION"
    ? d.items.filter((i) => i.product?.stock != null && Number(i.quantity) > Number(i.product.stock)).map((i) => ({ i, short: Number(i.quantity) - Number(i.product!.stock) }))
    : [];
  const productionAgreed = d.events.some((e) => e.note === "productionAgreed|");
  const crossBorder = d.buyer.country !== d.seller.country;
  // One mode for the quote shown and the policy written.
  const insMode = d.bookings[0]?.offer.mode ?? d.tracking[0]?.mode ?? "MULTIMODAL";
  const insQuote = insuranceFor({ mode: insMode, goods: Number(d.goodsTotal), freight: Number(d.freight ?? 0), currency: d.currency, incoterm: d.incoterm, rates });
  const bankQuote = bankFeesFor({ method: d.paymentMethod, amount: Number(d.goodsTotal) + Number(d.freight ?? 0), currency: d.currency, rates, crossBorder, services: mergeServices(bankJson) });
  const change = d.changes[0];
  // Long-term contract: once every delivery is accepted, the final acceptance starts from their sum.
  const ltAccepted = d.shipments.length && d.shipments.every((sh) => sh.status === "ACCEPTED") ? d.shipments.reduce((a, sh) => a + Number(sh.accepted ?? 0), 0) : null;
  const fx = d.freightFx as { amount: number; currency: string; rate: number; at: string } | null;
  // Estimate of every cost of the deal on its Incoterms rule: the reference for "other costs".
  const hs = d.items.find((i) => i.product?.hsCode)?.product?.hsCode ?? null;
  const mainMode = d.bookings[0]?.offer.mode ?? (crossBorder ? "SEA" : "ROAD");
  const dealTons = d.items.reduce((s, it) => s + ((it.product ? unitKg(it.product.unit, it.product.unitWeightKg) : null) ?? 0) * Number(it.quantity), 0) / 1000;
  const sheet = costSheet({
    goods: Number(d.goodsTotal), currency: d.currency, rates, incoterm: d.incoterm, origin: d.seller.country, dest: d.buyer.country, hs, qty: d.items.length === 1 ? Number(d.items[0].quantity) : 1, unit: d.items.length === 1 ? d.items[0].product?.unit : undefined,
    freight: d.freight != null ? { total: Number(d.freight), legs: [{ mode: mainMode, rub: 1, days: 0 }], days: 0 } : null,
    duty: hs ? await getDuty(d.buyer.country, d.seller.country, hs) : null,
    cargo: d.items.find((i) => i.product?.cargoClass)?.product?.cargoClass ?? null,
    payment: d.paymentMethod, params: cc.params, bank: cc.bank, partners: cc.partners, tons: dealTons || null,
  });
  const OTHER_GROUPS = ["special", "export", "certs", "port", "docs", "compliance", "levies", "after"];
  const otherLines = sheet.lines.filter((l) => l.payer === "buyer" && l.amount != null && !l.info && !l.optional && (OTHER_GROUPS.includes(l.group) || (l.group === "import" && !isDutyLine(l.id))));
  const otherQuote = otherLines.reduce((a, l) => a + (l.amount ?? 0), 0);
  const forum = d.arbitration ?? sheet.arbitration;
  const claimDays = d.claimDays ?? COST_DEFAULTS.claimDays;
  // Simple electronic signatures: the latest of each side, valid while the terms keep the same hash.
  const hash = contractHash(d);
  const sig = (who: "buyer" | "seller") => {
    const e = d.events.find((ev) => ev.note?.startsWith(`signed|${who}|`));
    return e ? { at: e.createdAt, by: e.user?.name ?? "—", valid: e.note!.split("|")[2] === hash } : null;
  };
  const sigs = { buyer: sig("buyer"), seller: sig("seller") };
  const transportDoc = mainMode === "SEA" ? "BILL_OF_LADING" : "OTHER";
  const needDocs: { kind: (typeof DOC_KINDS)[number]; label: string }[] = [
    { kind: "CONTRACT", label: t.docKind.CONTRACT },
    { kind: "INVOICE", label: t.docKind.INVOICE },
    { kind: "PACKING_LIST", label: t.docKind.PACKING_LIST },
    { kind: transportDoc, label: x.transportDoc },
    ...sheet.lines.filter((l) => l.group === "certs").map((l) => ({ kind: "CERTIFICATE" as const, label: lineLabel(l, dict) })),
    ...(sheet.lines.some((l) => l.id === "import.broker") ? [{ kind: "CUSTOMS" as const, label: x.customsDocs }] : []),
    ...(sheet.lines.some((l) => l.id === "insurance") ? [{ kind: "OTHER" as const, label: x.insurancePolicy }] : []),
  ];
  const hidden = (
    <>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="dealId" value={d.id} />
    </>
  );
  // Event notes are "key|details"; free text (dispute reasons) has no key.
  const noteText = (note: string) => {
    const [key, rest] = note.includes("|") ? note.split("|", 2) : ["", note];
    const label = t.events[key as keyof typeof t.events];
    if (key === "signed") return `${label} ${rest === "buyer" ? t.buyer : t.seller}`;
    if (key === "tracking") { const [st, ...more] = rest.split(" · "); return `${label} ${[dict.bx.track.statuses[st as keyof typeof dict.bx.track.statuses] ?? st, ...more].join(" · ")}`; }
    return label ? `${label} ${rest}` : rest;
  };
  const when = (x: Date) => new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" }).format(x);
  const now = new Date();

  return (
    <div className="space-y-6">
      {d.approval && (
        <div className={`rounded-lg border p-4 text-sm ${d.approval === "PENDING" ? "border-amber-300 bg-amber-50" : "border-red-300 bg-red-50"}`} data-testid="approval-banner">
          {d.approval === "PENDING" ? dict.bx.corp.waiting : dict.bx.corp.rejectedBanner}{" "}
          <Link href={`/${lang}/account/spend#approvals`} className="text-blue-700 underline">{dict.bx.corp.spendTitle}</Link>
        </div>
      )}
      <header className={card}>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded px-2 py-0.5 font-medium ${d.status === "DISPUTE" ? "bg-red-100 text-red-700" : "bg-blue-50 text-blue-700"}`}>{t.status[d.status]}</span>
          <span className="text-slate-500">{t.opened} {when(d.createdAt)}</span>
        </div>
        <h1 className="mt-2 text-2xl font-bold">{d.rfq?.title ?? (d.items.length ? `${dict.cart.orderNo} ${d.id.slice(-6).toUpperCase()}` : t.title)}</h1>
        <div className="mt-1 text-sm text-slate-600">
          {t.seller}: <Link className="hover:underline" href={`/${lang}/companies/${urlKey(d.seller)}`}>{d.seller.name}</Link> ({countryName(d.seller.country, lang)}) ·{" "}
          {t.buyer}: <Link className="hover:underline" href={`/${lang}/companies/${urlKey(d.buyer)}`}>{d.buyer.name}</Link> ({countryName(d.buyer.country, lang)}) · {d.incoterm}
          {d.rfq && <> · <Link href={`/${lang}/rfq/${urlKey(d.rfq)}`} className="text-blue-700">{t.fromTender}</Link></>}
        </div>
        {/* Stage tracker */}
        <ol className="mt-5 grid grid-cols-7 gap-1 text-center text-[11px]">
          {FLOW.map((s, i) => (
            <li key={s} className={`rounded px-1 py-2 ${i < stage || d.status === "CLOSED" ? "bg-emerald-600 text-white" : i === stage ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-500"}`}>
              {t.status[s]}
            </li>
          ))}
        </ol>
        {err && x.errors[err as keyof typeof x.errors] && (
          <p role="alert" data-testid="deal-error" className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{x.errors[err as keyof typeof x.errors]}</p>
        )}
        {shortage.length > 0 && (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="deal-shortage">
            {shortage.map(({ i, short }) => (
              <div key={i.id}>{x.shortage.replace("{name}", tr(i.name, lang)).replace("{stock}", formatNumber(i.product!.stock!, lang)).replace("{short}", formatNumber(short, lang)).replace(/\{unit\}/g, i.unit)}</div>
            ))}
            {productionAgreed ? <div className="mt-1 font-medium">{x.productionAgreed}</div> : side === "buyer" ? <div className="mt-1">{x.shortageBuyer}</div> : (
              <form action={agreeProduction} className="mt-2">{hidden}<button className="rounded border border-amber-400 bg-white px-2 py-1 text-xs" data-testid="agree-production">{x.agreeProduction}</button></form>
            )}
          </div>
        )}
        {noFreight && !["CLOSED", "CANCELLED"].includes(d.status) && (
          <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="deal-no-freight">{x.freightMissing}</p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {next && next !== "CLOSED" && !d.approval && canAdvance(d.status, side) && (
            <form action={advanceDeal} className="flex flex-wrap items-center gap-3">
              {hidden}
              {shortage.length > 0 && side === "seller" && !productionAgreed && (
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="overStock" value="1" required data-testid="over-stock" /> {x.agreeProduction}</label>
              )}
              <button className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">{t.next[d.status as keyof typeof t.next]} →</button>
            </form>
          )}
          {d.status === "NEGOTIATION" && d.termsBy && canAdvance(d.status, side) && (
            <span className="text-xs text-slate-500">{d.termsBy === company.id ? x.waitOther : x.otherChanged}</span>
          )}
          {next && !canAdvance(d.status, side) && d.status !== "DISPUTE" && <span className="text-sm text-slate-500">{t.waiting}: {t.next[d.status as keyof typeof t.next]}</span>}
          {d.status === "DISPUTE" && (!d.disputeBy || d.disputeBy === company.id) && (
            <form action={resolveDispute}>{hidden}<button className="rounded-md border border-slate-300 px-3 py-2 text-sm">{t.resolve}</button></form>
          )}
          {canDispute(d.status) && (
            <details className="text-sm">
              <summary className="cursor-pointer text-red-700">{t.dispute}</summary>
              <form action={disputeDeal} className="mt-2 flex gap-2">{hidden}<input name="note" required placeholder={t.disputeNote} className={input} /><button className="rounded-md bg-red-700 px-3 py-2 text-white">{t.dispute}</button></form>
            </details>
          )}
          {canCancel(d.status) && (
            <form action={cancelDeal}>{hidden}<button className="text-sm text-slate-500 hover:text-red-700 hover:underline">{t.cancel}</button></form>
          )}
        </div>
      </header>

      {d.status === "DELIVERED" && side === "buyer" && (
        <section id="accept" className={`${card} border-emerald-300`} data-testid="accept-form">
          <h2 className="mb-2 font-semibold">{x.acceptTitle}</h2>
          <p className="mb-3 text-sm text-slate-600">{x.acceptHint}</p>
          <form action={acceptDeal} className="space-y-2 text-sm">
            {hidden}
            {d.items.map((i) => (
              <label key={i.id} className="flex items-center justify-between gap-3">
                <span>{tr(i.name, lang)} · {formatNumber(i.quantity, lang)} {i.unit}</span>
                <span className="flex items-center gap-1">{x.accepted}
                  <input name={`acc_${i.id}`} type="number" min="0" max={String(i.quantity)} step="any" defaultValue={ltAccepted != null && d.items.length === 1 ? String(ltAccepted) : String(i.quantity)} className="w-32 rounded-md border border-slate-300 px-2 py-1 text-end" />
                  {i.unit}
                </span>
              </label>
            ))}
            <button className="rounded-md bg-emerald-700 px-4 py-2 font-semibold text-white">{x.acceptButton}</button>
          </form>
        </section>
      )}

      {d.items.length > 0 && (
        <section className={card} data-testid="order-items">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{dict.cart.orderItems}</h2>
            {side === "buyer" && d.rfq && d.rfq.buyerId === company.id && (
              <form action={repeatRfq}>{hidden}<button className="rounded-md border border-[#364F9D] px-3 py-1 text-sm text-[#364F9D] hover:bg-[#364F9D] hover:text-white" data-testid="repeat-rfq">↻ {x.repeatRfq}</button></form>
            )}
            {side === "buyer" && d.items.some((i) => i.productId) && (
              <form action={repeatOrder}>{hidden}<button className="rounded-md border border-[#364F9D] px-3 py-1 text-sm text-[#364F9D] hover:bg-[#364F9D] hover:text-white" data-testid="repeat-order">↻ {x.repeatOrder}</button></form>
            )}
          </div>
          <table className="w-full text-sm">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 text-start font-medium">{dict.cart.product}</th>
                <th className="py-1 text-end font-medium">{dict.cart.quantity}</th>
                <th className="py-1 text-end font-medium">{dict.cart.price}</th>
                <th className="py-1 text-end font-medium">{dict.cart.sum}</th>
                {d.items.some((i) => i.fromStock != null || i.accepted != null) && <th className="py-1 text-end font-medium">{x.supplyCol}</th>}
              </tr>
            </thead>
            <tbody>
              {d.items.map((i) => (
                <tr key={i.id} className="border-t border-slate-100">
                  <td className="py-2">
                    {i.product ? <Link href={`/${lang}/products/${i.product.slug}`} className="hover:underline">{tr(i.name, lang)}</Link> : tr(i.name, lang)}
                    {i.sku && <span className="ms-2 text-xs text-slate-400">{i.sku}</span>}
                  </td>
                  <td className="py-2 text-end">{formatNumber(i.quantity, lang)} {i.unit}</td>
                  <td className="py-2 text-end">
                    {i.oldPrice && <span className="me-2 text-slate-400 line-through">{formatMoney(i.oldPrice, d.currency, lang)}</span>}
                    {formatMoney(i.price, d.currency, lang)}
                  </td>
                  <td className="py-2 text-end font-semibold">{formatMoney(Number(i.price) * Number(i.quantity), d.currency, lang)}</td>
                  {d.items.some((j) => j.fromStock != null || j.accepted != null) && (
                    <td className="py-2 text-end text-xs text-slate-600">
                      {i.fromStock != null && <div>{x.fromStock.replace("{n}", formatNumber(i.fromStock, lang))}{Number(i.quantity) > Number(i.fromStock) && ` · ${x.fromProduction.replace("{n}", formatNumber(Number(i.quantity) - Number(i.fromStock), lang))}`}</div>}
                      {i.accepted != null && <div className={Number(i.accepted) < Number(i.quantity) ? "text-amber-700" : "text-emerald-700"}>{x.acceptedQty.replace("{n}", formatNumber(i.accepted, lang))}</div>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {d.deliveryMethod && <div className="flex justify-between gap-3"><dt className="text-slate-500">{dict.cart.delivery}</dt><dd>{dict.cart.deliveryMethods[d.deliveryMethod as keyof typeof dict.cart.deliveryMethods] ?? d.deliveryMethod}</dd></div>}
            {d.paymentMethod && <div className="flex justify-between gap-3"><dt className="text-slate-500">{dict.cart.payment}</dt><dd>{dict.cart.paymentMethods[d.paymentMethod as keyof typeof dict.cart.paymentMethods] ?? d.paymentMethod}</dd></div>}
            {d.deliveryDate && <div className="flex justify-between gap-3"><dt className="text-slate-500">{dict.cart.date}</dt><dd>{d.deliveryDate.toLocaleDateString(lang)}</dd></div>}
            {d.deliveryAddress && <div className="flex justify-between gap-3"><dt className="text-slate-500">{dict.cart.address}</dt><dd className="text-end">{d.deliveryAddress}</dd></div>}
            {d.buyerComment && <div className="flex justify-between gap-3 sm:col-span-2"><dt className="text-slate-500">{dict.cart.comment}</dt><dd className="text-end whitespace-pre-line">{d.buyerComment}</dd></div>}
          </dl>
        </section>
      )}

      {d.status === "CLOSED" && (
        <section className={card}>
          <h2 className="font-semibold">{t.review}</h2>
          <p className="mb-3 text-xs text-slate-500">{t.reviewHint}</p>
          {d.reviews.some((r) => r.authorCompanyId === company.id) ? (
            <p className="text-sm text-emerald-700">{t.reviewed}</p>
          ) : (
            <form action={leaveReview} className="flex flex-wrap items-end gap-3 text-sm">
              {hidden}
              <label>{t.score}<select name="score" defaultValue="5" className={`${input} mt-1`}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}</select></label>
              <label className="min-w-64 flex-1">{t.comment}<input name="comment" className={`${input} mt-1`} /></label>
              <button className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white">{t.sendReview}</button>
            </form>
          )}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className={card}>
            <h2 className="mb-3 font-semibold">{t.messages}</h2>
            <div className="max-h-96 space-y-3 overflow-y-auto">
              {d.messages.length === 0 && <p className="text-sm text-slate-500">{t.noMessages}</p>}
              {d.messages.map((m) => (
                <div key={m.id} className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.companyId === company.id ? "ms-auto bg-blue-50" : "bg-slate-100"}`}>
                  <div className="text-[11px] text-slate-500">{m.company.name} · {m.user.name} · {when(m.createdAt)}</div>
                  <div className="whitespace-pre-line">{m.body}</div>
                </div>
              ))}
            </div>
            <form action={postMessage} className="mt-3 flex gap-2">
              {hidden}
              <textarea name="body" required rows={2} placeholder={t.write} aria-label={t.write} className={input} />
              <button className="self-end rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white">{t.send}</button>
            </form>
          </section>

          {d.shipments.length > 0 && (() => {
            // Payments cover deliveries in order: a delivery is paid when the money received reaches its running total.
            let run = 0;
            const unit = d.items[0]?.unit ?? "";
            const acc = d.shipments.reduce((a, sh) => a + Number(sh.accepted ?? 0), 0);
            return (
              <section className={card} id="shipments" data-testid="shipments">
                <h2 className="mb-1 font-semibold">{x.scheduleTitle.replace("{n}", String(d.shipments.length))}</h2>
                <p className="mb-2 text-xs text-slate-500">{x.scheduleSummary.replace("{acc}", formatNumber(acc, lang)).replace("{total}", formatNumber(d.shipments.reduce((a, sh) => a + Number(sh.quantity), 0), lang)).replace("{unit}", unit)}</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-slate-500"><tr><th className="text-start">#</th><th className="text-start">{x.dueDate}</th><th className="text-end">{x.qty}</th><th className="text-end">{x.amount}</th><th className="text-start ps-3">{x.shipStatus}</th><th className="text-start">{x.paidCol}</th><th /></tr></thead>
                    <tbody>
                      {d.shipments.map((sh) => {
                        run += Number(sh.amount);
                        const isPaid = paid + 0.01 >= run;
                        return (
                          <tr key={sh.id} className="border-t border-slate-100 align-top" data-testid={`shipment-${sh.seq}`} data-status={sh.status}>
                            <td className="py-1">{sh.seq}</td>
                            <td className="py-1">{new Intl.DateTimeFormat(lang, { dateStyle: "short" }).format(sh.dueDate)}</td>
                            <td className="py-1 text-end">{formatNumber(sh.quantity, lang)} {unit}</td>
                            <td className="py-1 text-end">{formatMoney(sh.amount, d.currency, lang)}</td>
                            <td className="py-1 ps-3">{x.shipStatuses[sh.status as keyof typeof x.shipStatuses]}{sh.accepted != null ? ` · ${formatNumber(sh.accepted, lang)} ${unit}` : ""}</td>
                            <td className={`py-1 ${isPaid ? "text-emerald-700" : "text-slate-500"}`}>{isPaid ? "✓" : "—"}</td>
                            <td className="py-1 text-end">
                              {side === "seller" && sh.status === "PLANNED" && !["NEGOTIATION", "CANCELLED", "CLOSED"].includes(d.status) && (
                                <form action={shipDelivery}>{hidden}<input type="hidden" name="shipmentId" value={sh.id} /><button className="rounded border border-slate-300 px-2 py-0.5 text-xs" data-testid={`ship-${sh.seq}`}>{x.markShipped}</button></form>
                              )}
                              {side === "buyer" && sh.status === "SHIPPED" && (
                                <form action={acceptDelivery} className="flex items-center justify-end gap-1">{hidden}<input type="hidden" name="shipmentId" value={sh.id} />
                                  <input name="accepted" type="number" min="0" max={Number(sh.quantity)} step="any" defaultValue={Number(sh.quantity)} aria-label={x.qty} className="w-20 rounded border border-slate-300 px-1 py-0.5 text-end text-xs" data-testid={`acc-input-${sh.seq}`} />
                                  <button className="rounded bg-emerald-700 px-2 py-0.5 text-xs font-semibold text-white" data-testid={`acc-${sh.seq}`}>{x.acceptDelivery}</button>
                                </form>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })()}

          <section className={card} id="tracking" data-testid="deal-tracking">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">{bx.track.dealTitle}</h2>
              {d.tracking[0] && <Link href={`/${lang}/track?ref=${encodeURIComponent(d.tracking[0].ref)}`} className="text-xs text-blue-700 hover:underline">{bx.track.publicLink} →</Link>}
            </div>
            {d.tracking.length === 0 ? <p className="text-sm text-slate-500">{bx.track.empty}</p> : <TrackingView events={d.tracking} lang={lang} dict={dict} />}
            {!["CANCELLED", "CLOSED"].includes(d.status) && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-blue-700">{bx.track.add}</summary>
                <form action={addTracking} className="mt-2 grid gap-2 sm:grid-cols-3" data-testid="tracking-form">
                  {hidden}
                  <label className="block text-xs">{bx.track.status}<select name="status" className={input}>{TRACKING.map((k) => <option key={k} value={k}>{bx.track.statuses[k]}</option>)}</select></label>
                  <label className="block text-xs">{bx.track.mode}<select name="mode" defaultValue={mainMode} className={input}>{TRACK_MODES.map((k) => <option key={k} value={k}>{bx.track.modes[k]}</option>)}</select></label>
                  <label className="block text-xs">{bx.track.ref}<input name="ref" defaultValue={d.tracking[0]?.ref ?? ""} className={input} /></label>
                  <label className="block text-xs">{bx.track.location}<input name="location" className={input} /></label>
                  <label className="block text-xs">{bx.track.eta}<input name="eta" type="date" className={input} /></label>
                  <label className="block text-xs">{bx.track.note}<input name="note" className={input} /></label>
                  <button className="rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white sm:col-span-3 sm:justify-self-start" data-testid="tracking-add">{bx.track.add}</button>
                </form>
              </details>
            )}
          </section>

          <section className={card}>
            <h2 id="documents" className="mb-3 font-semibold">{t.documents}</h2>
            <div className="mb-3 rounded border border-slate-200 p-3 text-sm" data-testid="trade-docs">
              <div className="font-medium">{bx.docs.block}</div>
              <p className="text-xs text-slate-500">{bx.docs.hint}</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {DOCS.map((k) => <Link key={k} href={`/${lang}/deals/${d.id}/docs/${k}`} target="_blank" className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50" data-testid={`doc-${k}`}>{bx.docs.kinds[k]}</Link>)}
              </div>
            </div>
            <div className="mb-3 rounded border border-slate-200 p-3 text-sm" data-testid="signatures">
              <div className="font-medium">{x.signTitle}</div>
              <p className="text-xs text-slate-500">{x.signHint}</p>
              <ul className="mt-1 space-y-0.5">
                {(["buyer", "seller"] as const).map((w) => {
                  const g = sigs[w];
                  return (
                    <li key={w} data-testid={`sig-${w}`} data-valid={g?.valid ? "1" : "0"}>
                      {w === "buyer" ? t.buyer : t.seller}: {g ? (g.valid ? `✓ ${x.signed.replace("{name}", g.by).replace("{date}", when(g.at))}` : <span className="text-amber-700">{x.signStale}</span>) : <span className="text-slate-500">{x.notSigned}</span>}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1 break-all font-mono text-[10px] text-slate-400">SHA-256 {hash}</p>
              {!sigs[side]?.valid && !d.approval && !["CANCELLED", "CLOSED"].includes(d.status) && (
                <form action={signContract} className="mt-2">{hidden}<button className="rounded-md bg-[#364F9D] px-3 py-1.5 text-sm font-semibold text-white" data-testid="sign-contract">{x.sign}</button></form>
              )}
            </div>
            <div className="mb-3 text-sm" data-testid="doc-checklist">
              <div className="font-medium">{x.docsNeeded}</div>
              <ul className="mt-1 grid gap-0.5 sm:grid-cols-2">
                {needDocs.map((n, k) => {
                  const has = d.documents.some((doc) => doc.kind === n.kind);
                  return <li key={k} className={has ? "text-emerald-700" : "text-slate-600"}>{has ? "✓" : "○"} {n.label}</li>;
                })}
              </ul>
            </div>
            {d.documents.length === 0 && <p className="text-sm text-slate-500">{t.noDocuments}</p>}
            <ul className="space-y-1 text-sm">
              {d.documents.map((doc) => (
                <li key={doc.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-1">
                  <span><span className="text-slate-500">{t.docKind[doc.kind]}:</span> <a href={doc.url} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-700 hover:underline">{doc.title}</a></span>
                  <span className="text-xs text-slate-500">{doc.company.name} · {when(doc.createdAt)}</span>
                </li>
              ))}
            </ul>
            <form action={addDocument} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.5fr_auto]">
              {hidden}
              <select name="kind" aria-label={t.documents} className={input}>{DOC_KINDS.map((k) => <option key={k} value={k}>{t.docKind[k]}</option>)}</select>
              <input name="title" required placeholder={t.docTitle} aria-label={t.docTitle} className={input} />
              <input name="url" type="url" required placeholder={t.docUrl} aria-label={t.docUrl} className={input} />
              <button className="rounded-md border border-slate-300 px-3 py-2 text-sm">{t.addDoc}</button>
            </form>
          </section>

          <section className={card}>
            <h2 className="mb-3 font-semibold">{t.history}</h2>
            <ul className="space-y-1 text-xs text-slate-600">
              {d.events.map((e) => (
                <li key={e.id}>{when(e.createdAt)} · {e.user?.name ?? "—"} · {e.status ? t.status[e.status] : ""}{e.note ? ` ${noteText(e.note)}` : ""}</li>
              ))}
              <li>{when(d.createdAt)} · {t.status.NEGOTIATION}</li>
            </ul>
          </section>
        </div>

        <aside className="space-y-6">
          <section className={`${card} text-sm`}>
            <h2 className="mb-3 font-semibold">{t.costs}</h2>
            <dl className="space-y-2">
              <div className="flex justify-between"><dt>{t.goods}</dt><dd>{formatMoney(d.goodsTotal, d.currency, lang)}</dd></div>
              <div className="flex justify-between"><dt>{t.freight}</dt><dd data-testid="deal-freight">{d.freight != null ? formatMoney(d.freight, d.currency, lang) : noFreight ? <span className="text-amber-700">{x.notAgreed}</span> : "—"}</dd></div>
              {fx && <div className="-mt-1 text-end text-xs text-slate-500" data-testid="freight-fx">{x.freightFx.replace("{amount}", formatMoney(fx.amount, fx.currency, lang)).replace("{rate}", formatNumber(fx.rate, lang)).replace("{date}", new Intl.DateTimeFormat(lang, { dateStyle: "short" }).format(new Date(fx.at)))}</div>}
              <div className="flex justify-between"><dt>{t.duties}</dt><dd>{d.duties != null ? formatMoney(d.duties, d.currency, lang) : "—"}</dd></div>
              <div className="flex justify-between"><dt>{x.insurance}</dt><dd>{d.insurance != null ? formatMoney(d.insurance, d.currency, lang) : "—"}</dd></div>
              <div className="flex justify-between"><dt>{x.bankFees}</dt><dd>{d.bankFees != null ? formatMoney(d.bankFees, d.currency, lang) : "—"}</dd></div>
              <div className="flex justify-between"><dt>{x.otherCosts}</dt><dd data-testid="deal-other">{d.otherCosts != null ? formatMoney(d.otherCosts, d.currency, lang) : "—"}</dd></div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt>{noFreight ? x.totalIncomplete : t.total}</dt><dd data-testid="deal-total">{formatMoney(total, d.currency, lang)}</dd></div>
              <div className="flex justify-between text-emerald-700"><dt>{t.paid}</dt><dd>{formatMoney(paid, d.currency, lang)}</dd></div>
              <div className="flex justify-between"><dt>{t.due}</dt><dd>{formatMoney(Math.max(total - paid, 0), d.currency, lang)}</dd></div>
            </dl>
            {d.status === "CLOSED" && d.acceptedTotal != null && (
              <dl className="mt-3 space-y-1 rounded bg-slate-50 p-2 text-xs" data-testid="settlement">
                <div className="flex justify-between"><dt>{x.acceptedTotal}</dt><dd>{formatMoney(d.acceptedTotal, d.currency, lang)}</dd></div>
                <div className="flex justify-between"><dt>{x.commission.replace("{p}", formatNumber(d.commissionRate ?? 0, lang))}</dt><dd data-testid="commission">{formatMoney(d.commission ?? 0, d.currency, lang)}</dd></div>
                {d.payout != null && <div className="flex justify-between"><dt>{x.payout}</dt><dd data-testid="payout">{formatMoney(d.payout, d.currency, lang)}</dd></div>}
                {d.refunded != null && <div className="flex justify-between"><dt>{x.refunded}</dt><dd data-testid="refunded">{formatMoney(d.refunded, d.currency, lang)}</dd></div>}
                {d.payout == null && <p className="text-slate-500">{x.commissionInvoiced}</p>}
              </dl>
            )}
            {change && (
              <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2 text-xs" data-testid="pending-change">
                <div className="font-medium">{change.companyId === company.id ? x.yourProposal : x.theirProposal}</div>
                <div>{t.freight}: {change.freight != null ? formatMoney(change.freight, d.currency, lang) : "—"} · {t.duties}: {change.duties != null ? formatMoney(change.duties, d.currency, lang) : "—"} · {x.insurance}: {change.insurance != null ? formatMoney(change.insurance, d.currency, lang) : "—"} · {x.bankFees}: {change.bankFees != null ? formatMoney(change.bankFees, d.currency, lang) : "—"} · {x.otherCosts}: {change.otherCosts != null ? formatMoney(change.otherCosts, d.currency, lang) : "—"}</div>
                <form action={decideChange} className="mt-1 flex gap-2">
                  {hidden}<input type="hidden" name="changeId" value={change.id} />
                  {change.companyId === company.id ? (
                    <button name="decision" value="withdraw" className="rounded border border-slate-300 px-2 py-1">{x.withdraw}</button>
                  ) : (
                    <>
                      <button name="decision" value="accept" className="rounded bg-emerald-700 px-2 py-1 font-semibold text-white">{x.acceptChange}</button>
                      <button name="decision" value="reject" className="rounded px-2 py-1 text-red-700 hover:bg-red-50">{x.rejectChange}</button>
                    </>
                  )}
                </form>
              </div>
            )}
            {(costsEditable(d.status) || costsProposable(d.status)) && (
              <details className="mt-3">
                <summary className="cursor-pointer text-blue-700">{costsEditable(d.status) ? t.editCosts : x.proposeCosts}</summary>
                <form key={`costs-${d.freight}-${d.duties}-${d.insurance}-${d.bankFees}-${d.otherCosts}`} action={costsEditable(d.status) ? updateCosts : proposeCosts} className="mt-2 space-y-2">
                  {hidden}
                  <label className="block">{t.freight}
                    <span className="flex gap-2"><input name="freight" type="number" min="0" step="any" defaultValue={d.freight != null ? String(d.freight) : ""} className={input} data-testid="freight-input" />
                      <select name="freightCurrency" defaultValue={d.currency} aria-label={x.freightCurrency} className={`${input} w-24`} data-testid="freight-currency">{Object.keys(rates).sort().map((c) => <option key={c} value={c}>{c}</option>)}</select></span>
                    <span className="text-xs text-slate-500">{x.freightFxHint.replace("{cur}", d.currency)}</span></label>
                  <label className="block">{t.duties}, {d.currency}<input name="duties" type="number" min="0" step="any" defaultValue={d.duties != null ? String(d.duties) : ""} className={input} /></label>
                  <label className="block">{x.insurance}, {d.currency}<input name="insurance" type="number" min="0" step="any" defaultValue={d.insurance != null ? String(d.insurance) : ""} className={input} />
                    <span className="text-xs text-slate-500">{(insQuote.bySeller ? x.insuranceBySeller : x.insuranceHint).replace("{p}", formatNumber(insQuote.ratePct, lang)).replace("{v}", formatMoney(insQuote.premium, d.currency, lang))}</span></label>
                  <label className="block">{x.bankFees}, {d.currency}<input name="bankFees" type="number" min="0" step="any" defaultValue={d.bankFees != null ? String(d.bankFees) : ""} className={input} />
                    <span className="text-xs text-slate-500">{x.bankHint.replace("{v}", formatMoney(bankQuote.total, d.currency, lang))} {bankQuote.fees.map((f) => `${x.bank[f.id as keyof typeof x.bank] ?? f.id} ${formatMoney(f.amount, d.currency, lang)}`).join(" · ")}</span></label>
                  <label className="block">{x.otherCosts}, {d.currency}<input name="otherCosts" type="number" min="0" step="any" defaultValue={d.otherCosts != null ? String(d.otherCosts) : ""} className={input} data-testid="other-costs" />
                    <span className="text-xs text-slate-500">{x.otherHint.replace("{v}", formatMoney(otherQuote, d.currency, lang))}</span></label>
                  {costsEditable(d.status) && (
                    <>
                      <label className="block">{x.claimDays}<input name="claimDays" type="number" min="1" max="365" defaultValue={claimDays} className={input} /></label>
                      <label className="block">{x.arbitration}<select name="arbitration" defaultValue={forum} className={input} data-testid="arbitration">{ARBITRATION.map((a) => <option key={a} value={a}>{dict.costs.forums[a]}</option>)}</select></label>
                    </>
                  )}
                  <p className="text-xs text-slate-500">{costsEditable(d.status) ? t.costsHint : x.proposeHint}</p>
                  <button className="rounded-md border border-slate-300 px-3 py-1.5">{costsEditable(d.status) ? t.save : x.propose}</button>
                </form>
              </details>
            )}
            <p className="mt-3 text-xs text-slate-600" data-testid="deal-claims">{dict.costs.lines["docs.claims"].replace("{days}", String(claimDays)).replace("{forum}", dict.costs.forums[forum as keyof typeof dict.costs.forums] ?? forum)}</p>
            <CostSheetView s={sheet} qty={1} unit="—" lang={lang} dict={dict} />
          </section>

          <section className={`${card} text-sm`}>
            <h2 className="mb-3 font-semibold">{t.payments}</h2>
            {d.payments.length === 0 && <p className="text-slate-500">{t.noPayments}</p>}
            {held > 0 && <p className="mb-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">{t.escrowHeld}: {formatMoney(held, d.currency, lang)}</p>}
            {d.payments.map((p) => {
              const ins = (p.instructions ?? {}) as Record<string, string>;
              const rail = rails.find((r) => r.id === p.provider);
              // A crypto invoice's rate holds for 30 minutes; after that the buyer asks for a new one.
              const expired = p.status === "PENDING" && !!ins.validUntil && new Date(ins.validUntil) < now;
              return (
                <div key={p.id} className="border-b border-slate-100 py-2">
                  <div className="flex justify-between"><span className="font-medium">{formatMoney(p.amount, p.currency, lang)}</span><span className="text-xs">{t.paymentStatus[p.status]}</span></div>
                  <div className="text-xs text-slate-500">{t.rails[p.provider as keyof typeof t.rails] ?? p.provider}{p.reference ? ` · ${p.reference}` : ""} · {when(p.createdAt)}</div>
                  {p.status === "PENDING" && Object.keys(ins).length > 0 && (
                    <dl className="mt-1 rounded bg-slate-50 p-2 text-xs">
                      {Object.entries(ins).filter(([, v]) => v).sort(([a], [b]) => insRank(a) - insRank(b)).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-2" data-testid={`ins-${k}`}>
                          <dt className="text-slate-500">{x.ins[k as keyof typeof x.ins] ?? k}</dt>
                          <dd className={`break-all ${k === "validUntil" ? (expired ? "font-semibold text-red-700" : "") : "font-mono"}`}>{k === "validUntil" ? when(new Date(v)) : v}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {expired && (
                    <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800" data-testid="quote-expired">
                      {x.quoteExpired}
                      {side === "buyer" && <form action={cancelPayment} className="mt-1">{hidden}<input type="hidden" name="paymentId" value={p.id} /><button className="rounded border border-amber-700 px-2 py-0.5 text-xs text-amber-800" data-testid="quote-cancel">{x.quoteCancel}</button></form>}
                    </div>
                  )}
                  {side === "seller" && p.status === "PENDING" && p.provider === "manual" && (
                    <form action={confirmPayment} className="mt-1">{hidden}<input type="hidden" name="paymentId" value={p.id} /><button className="rounded bg-emerald-700 px-2 py-1 text-xs font-semibold text-white">{t.confirmReceipt}</button></form>
                  )}
                  {side === "buyer" && p.status === "PENDING" && rail?.sandbox && !expired && (
                    <form action={simulateProvider} className="mt-1">{hidden}<input type="hidden" name="paymentId" value={p.id} /><button className="rounded border border-dashed border-slate-400 px-2 py-1 text-xs">{t.simulate}</button></form>
                  )}
                </div>
              );
            })}
            {side === "buyer" && !d.approval && !["CLOSED", "CANCELLED"].includes(d.status) && payable > 0.005 && (
              <form key={`pay-${d.payments.length}-${paid}`} action={startPayment} className="group mt-3 space-y-2">
                {hidden}
                <fieldset className="space-y-1">
                  <legend className="mb-1 text-xs text-slate-500">{t.payWith}</legend>
                  {rails.map((r, i) => (
                    <label key={r.id} className="flex items-start gap-2">
                      <input type="radio" name="provider" value={r.id} defaultChecked={i === 0} className="mt-1" />
                      <span>{t.rails[r.id as keyof typeof t.rails] ?? r.id}{r.sandbox && <span className="ms-1 rounded bg-slate-100 px-1 text-[10px] uppercase text-slate-500">{t.sandbox}</span>}
                        <span className="block text-xs text-slate-500">{t.railHints[r.id as keyof typeof t.railHints]}</span></span>
                    </label>
                  ))}
                </fieldset>
                {rails.some((r) => r.id === "crypto") && (
                  <label className="hidden group-has-[input[value=crypto]:checked]:block" data-testid="pay-asset">{x.payAsset}
                    <select name="asset" defaultValue={PAY_ASSETS[0].id} className={input}>
                      {PAY_ASSETS.map((a) => <option key={a.id} value={a.id}>{a.coin} · {a.network}</option>)}
                    </select>
                    <span className="mt-0.5 block text-xs text-slate-500">{x.payAssetHint.replace("{m}", String(QUOTE_MINUTES))}</span>
                  </label>
                )}
                <label className="block">{t.amount}, {d.currency}<input name="amount" type="number" min="0" step="any" required max={payable.toFixed(2)} defaultValue={payable.toFixed(2)} className={input} /></label>
                <input name="reference" placeholder={t.reference} aria-label={t.reference} className={input} />
                <p className="text-xs text-slate-500" data-testid="pay-terms">{x.payTerms} <Link href={`/${lang}/info/terms`} className="text-blue-700 underline">{dict.legal.docs.terms.title}</Link></p>
                <button className="w-full rounded-md bg-blue-700 px-3 py-2 font-semibold text-white">{t.pay}</button>
              </form>
            )}
          </section>

          <section className={`${card} text-sm`}>
            <h2 className="mb-3 font-semibold">{t.logistics}</h2>
            {d.bookings.length === 0 && <p className="text-slate-500">{t.noLogistics}</p>}
            {d.bookings.map((b) => (
              <Link key={b.id} href={`/${lang}/logistics/${b.offerId}`} className="block border-b border-slate-100 py-2 hover:bg-slate-50">
                <div className="font-medium">{b.offer.origin} → {b.offer.destination}</div>
                <div className="text-xs text-slate-500">{b.offer.carrier.name} · {formatNumber(b.quantity, lang)} {b.offer.capacityUnit} · {formatMoney(Number(b.price) * Number(b.quantity), b.offer.currency, lang)} · {dict.offerPage.status[b.status]}</div>
              </Link>
            ))}
            <Link href={`/${lang}/logistics?to=${d.buyer.country}`} className="mt-2 inline-block text-blue-700">{t.findTransport} →</Link>
          </section>

          <section className={`${card} text-sm`} id="freight-tenders" data-testid="deal-tenders">
            <h2 className="mb-1 font-semibold">{bx.ft.dealBlock}</h2>
            <p className="mb-2 text-xs text-slate-500">{bx.ft.dealBlockHint}</p>
            {d.freightTenders.map((ft) => (
              <Link key={ft.id} href={`/${lang}/freight/tenders/${ft.id}`} className="block border-b border-slate-100 py-1.5 hover:bg-slate-50">
                <div className="font-medium">{ft.origin} → {ft.destination}</div>
                <div className="text-xs text-slate-500">{bx.ft.statuses[ft.status as keyof typeof bx.ft.statuses]} · {bx.ft.offers}: {ft._count.bids}</div>
              </Link>
            ))}
            {side === "buyer" || d.incoterm.match(/^(CFR|CIF|CPT|CIP|DAP|DPU|DDP)$/) ? (
              !["CANCELLED", "CLOSED"].includes(d.status) && <Link href={`/${lang}/freight/tenders/new?deal=${d.id}`} className="mt-2 inline-block rounded-md bg-[#364F9D] px-3 py-1.5 font-semibold text-white" data-testid="tender-from-deal">{bx.ft.dealOpen}</Link>
            ) : null}
          </section>

          <section className={`${card} text-sm`} id="insurance" data-testid="deal-insurance">
            <h2 className="mb-1 font-semibold">{bx.insurance.dealTitle}</h2>
            <p className="text-xs text-slate-500">{bx.insurance.quoteLine.replace("{insured}", formatMoney((Number(d.goodsTotal) + Number(d.freight ?? 0)) * 1.1, d.currency, lang)).replace("{premium}", formatMoney(insQuote.premium, d.currency, lang)).replace("{rate}", formatNumber(insQuote.ratePct, lang))}</p>
            {d.policies.map((pol) => (
              <div key={pol.id} className="mt-2 rounded bg-emerald-50 p-2 text-xs" data-testid="policy">
                <div className="font-medium">{bx.insurance.policy} {pol.number}{pol.sandbox && <span className="ms-1 rounded bg-slate-200 px-1 text-[10px] uppercase">{bx.insurance.sandboxBadge}</span>}</div>
                <div>{pol.insurer} · {formatMoney(pol.sumInsured, pol.currency, lang)} · {formatMoney(pol.premium, pol.currency, lang)} · {bx.insurance.issued} {when(pol.createdAt)}</div>
              </div>
            ))}
            {!INSURER_CONNECTED && !sandboxFor(d) && <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800" data-testid="insurance-planned">{dict.launch.insurance}</p>}
            {(INSURER_CONNECTED || sandboxFor(d)) && d.policies.length === 0 && !["CANCELLED", "CLOSED"].includes(d.status) && (
              <form action={insureCargo} className="mt-2">
                {hidden}
                <input type="hidden" name="mode" value={insMode} />
                <p className="mb-1 text-xs text-slate-500">{costsEditable(d.status) ? bx.insurance.inCosts : bx.insurance.outside}</p>
                <button className="rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white" data-testid="insure">{bx.insurance.buy}</button>
              </form>
            )}
          </section>

          <section className={`${card} text-sm`}>
            <Link href={`/${lang}/finance?deal=${d.id}`} className="text-blue-700 hover:underline" data-testid="deal-finance">{bx.finance.dealLink} →</Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
