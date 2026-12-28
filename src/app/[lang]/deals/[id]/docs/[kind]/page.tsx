import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { contractHash } from "@/lib/contract";
import { COST_DEFAULTS } from "@/lib/landed-cost";
import { dealTotal } from "@/lib/deal";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t as tr, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { requireCompany } from "@/lib/seller";
import { DOCS, type DocKindX } from "@/lib/trade-docs";

type Kind = DocKindX;

export async function generateMetadata({ params }: PageProps<"/[lang]/deals/[id]/docs/[kind]">) {
  const { lang, kind } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.bx.docs.kinds[kind as Kind] ?? kind, robots: { index: false } };
}

/** Print-ready trade documents built from the deal: contract, proforma, commercial invoice, packing list, specification. */
export default function DocPage(props: PageProps<"/[lang]/deals/[id]/docs/[kind]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-200" />}>
      <DocPageBody {...props} />
    </Suspense>
  );
}

async function DocPageBody({ params }: PageProps<"/[lang]/deals/[id]/docs/[kind]">) {
  const { lang, id, kind } = await params;
  if (!hasLocale(lang) || !(DOCS as readonly string[]).includes(kind)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-100" />}>
      <Doc lang={lang} dict={dict} id={id} kind={kind as Kind} />
    </Suspense>
  );
}

const cell = "border border-slate-400 px-2 py-1";

async function Doc({ lang, dict, id, kind }: { lang: Locale; dict: Dictionary; id: string; kind: Kind }) {
  const { company } = await requireCompany(lang);
  const d = await db.deal.findUnique({
    where: { id },
    include: {
      buyer: true, seller: true, rfq: true, payments: true,
      items: { include: { product: { select: { hsCode: true, originCountry: true, unitWeightKg: true, unitVolumeM3: true } } } },
      events: { include: { user: true }, orderBy: { createdAt: "desc" } },
      bookings: { include: { offer: true } },
      tracking: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!d || (d.buyerId !== company.id && (d.sellerId !== company.id || d.approval))) notFound();
  const x = dict.bx.docs;
  const no = `${x.prefix[kind]}-${d.id.slice(-6).toUpperCase()}`;
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(new Date());
  const items = d.items.length
    ? d.items.map((i) => {
        const qty = Number(i.quantity);
        const net = i.product?.unitWeightKg != null ? Number(i.product.unitWeightKg) * qty : null;
        return { name: tr(i.name, lang), sku: i.sku, hs: i.product?.hsCode ?? "", origin: i.product?.originCountry ?? d.seller.country, qty, unit: i.unit, price: Number(i.price), sum: Number(i.price) * qty, net, vol: i.product?.unitVolumeM3 != null ? Number(i.product.unitVolumeM3) * qty : null };
      })
    : [{ name: d.rfq?.title ?? dict.deal.title, sku: null, hs: "", origin: d.seller.country, qty: 1, unit: "lot", price: Number(d.goodsTotal), sum: Number(d.goodsTotal), net: null, vol: null }];
  const goods = items.reduce((a, i) => a + i.sum, 0);
  const total = dealTotal(d);
  // Every cost agreed in the deal, so that each total on paper is the sum of the lines above it.
  const costs = ([[dict.deal.freight, d.freight], [dict.dealX.insurance, d.insurance], [dict.deal.duties, d.duties], [dict.dealX.bankFees, d.bankFees], [dict.dealX.otherCosts, d.otherCosts]] as const)
    .filter(([, v]) => v != null && Number(v) !== 0).map(([label, v]) => [label, Number(v)] as const);
  const net = items.reduce((a, i) => a + (i.net ?? 0), 0);
  const gross = net ? net * 1.05 : 0;
  const vol = items.reduce((a, i) => a + (i.vol ?? 0), 0);
  const party = (c: typeof d.buyer) => (
    <div className="text-sm">
      <div className="font-semibold">{c.name}</div>
      <div>{[c.city, countryName(c.country, lang)].filter(Boolean).join(", ")}</div>
      {c.regNumber && <div>{c.regScheme ?? x.reg}: {c.regNumber}</div>}
      {c.website && <div>{c.website}</div>}
    </div>
  );
  const money = (v: number) => formatMoney(v, d.currency, lang);
  const sig = (who: "buyer" | "seller") => d.events.find((e) => e.note?.startsWith(`signed|${who}|`));
  const hash = contractHash(d);
  const transport = d.bookings[0]?.offer;
  const ref = d.tracking[0]?.ref;
  const payTerms = d.paymentMethod ? dict.cart.paymentMethods[d.paymentMethod as keyof typeof dict.cart.paymentMethods] ?? d.paymentMethod : x.byAgreement;

  return (
    <div className="mx-auto max-w-[900px] space-y-5 bg-white text-[13px] text-black print:max-w-none" data-testid="trade-doc" data-kind={kind}>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/${lang}/deals/${d.id}#documents`} className="text-sm text-brand hover:underline">← {dict.deal.title}</Link>
        <div className="flex flex-wrap gap-2 text-sm">
          {DOCS.map((k) => <Link key={k} href={`/${lang}/deals/${d.id}/docs/${k}`} className={`border px-2 py-1 ${k === kind ? "border-brand bg-brand text-white" : "border-line"}`}>{x.kinds[k]}</Link>)}
        </div>
        <PrintButton label={x.print} />
      </div>
      <p className="text-xs text-slate-500 print:hidden">{x.printHint}</p>

      <header className="flex justify-between gap-4 border-b-2 border-black pb-3">
        <div>
          <h1 className="text-xl font-bold uppercase">{x.kinds[kind]}</h1>
          <div>№ {no} · {date}</div>
        </div>
        <div className="text-end text-xs">YMY · {x.platform}<br />{x.dealRef}: {d.id.slice(-6).toUpperCase()}</div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <div><div className="mb-1 text-xs uppercase text-slate-500">{kind === "invoice" || kind === "proforma" || kind === "packing" ? x.shipper : x.seller}</div>{party(d.seller)}</div>
        <div><div className="mb-1 text-xs uppercase text-slate-500">{kind === "invoice" || kind === "proforma" || kind === "packing" ? x.consignee : x.buyer}</div>{party(d.buyer)}</div>
      </div>

      {kind === "contract" && (
        <ol className="list-decimal space-y-2 ps-5">
          <li><b>{x.c.subject}</b> {x.c.subjectText.replace("{spec}", `${x.prefix.spec}-${d.id.slice(-6).toUpperCase()}`)}</li>
          <li><b>{x.c.price}</b> {x.c.priceText.replace("{total}", money(goods)).replace("{currency}", d.currency).replace("{incoterm}", `${d.incoterm} Incoterms® 2020`)}{costs.length > 0 && <span data-testid="contract-costs"> {costs.map(([label, v]) => `${label}: ${money(v)}`).join("; ")}. {x.toPay}: <b>{money(total)}</b>.</span>}</li>
          <li><b>{x.c.payment}</b> {payTerms}. {x.c.paymentText}</li>
          <li><b>{x.c.delivery}</b> {x.c.deliveryText.replace("{incoterm}", d.incoterm).replace("{date}", d.deliveryDate ? new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(d.deliveryDate) : x.byAgreement).replace("{address}", d.deliveryAddress ?? countryName(d.buyer.country, lang))}</li>
          <li><b>{x.c.acceptance}</b> {x.c.acceptanceText.replace("{days}", String(d.claimDays ?? COST_DEFAULTS.claimDays))}</li>
          <li><b>{x.c.force}</b> {x.c.forceText}</li>
          <li><b>{x.c.disputes}</b> {x.c.disputesText.replace("{forum}", dict.costs.forums[(d.arbitration ?? "ICC") as keyof typeof dict.costs.forums] ?? d.arbitration ?? "ICC")}</li>
          <li><b>{x.c.final}</b> {x.c.finalText}</li>
        </ol>
      )}

      {kind !== "contract" && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3 print:grid-cols-3">
          <div><dt className="text-xs text-slate-500">{x.terms}</dt><dd>{d.incoterm} Incoterms® 2020</dd></div>
          <div><dt className="text-xs text-slate-500">{x.payment}</dt><dd>{payTerms}</dd></div>
          <div><dt className="text-xs text-slate-500">{x.currency}</dt><dd>{d.currency}</dd></div>
          {transport && <div><dt className="text-xs text-slate-500">{x.transport}</dt><dd>{transport.origin} → {transport.destination} ({transport.mode})</dd></div>}
          {ref && <div><dt className="text-xs text-slate-500">{x.ref}</dt><dd>{ref}</dd></div>}
          {d.deliveryAddress && <div><dt className="text-xs text-slate-500">{x.address}</dt><dd>{d.deliveryAddress}</dd></div>}
        </dl>
      )}

      {(kind !== "contract") && (
        <table className="w-full border-collapse" data-testid="doc-items">
          <thead className="bg-slate-100">
            <tr>
              <th className={cell}>#</th><th className={`${cell} text-start`}>{x.goods}</th><th className={cell}>{x.hs}</th>
              {kind !== "packing" && <th className={cell}>{x.origin}</th>}
              <th className={cell}>{x.qty}</th>
              {kind === "packing" ? <><th className={cell}>{x.net}</th><th className={cell}>{x.gross}</th><th className={cell}>{x.volume}</th></> : <><th className={cell}>{x.price}</th><th className={cell}>{x.sum}</th></>}
            </tr>
          </thead>
          <tbody>
            {items.map((i, k) => (
              <tr key={k}>
                <td className={`${cell} text-center`}>{k + 1}</td>
                <td className={cell}>{i.name}{i.sku ? ` (${i.sku})` : ""}</td>
                <td className={`${cell} text-center`}>{i.hs || "—"}</td>
                {kind !== "packing" && <td className={`${cell} text-center`}>{countryName(i.origin, lang)}</td>}
                <td className={`${cell} text-end`}>{formatNumber(i.qty, lang)} {i.unit}</td>
                {kind === "packing" ? (
                  <><td className={`${cell} text-end`}>{i.net != null ? formatNumber(Math.round(i.net * 10) / 10, lang) : "—"}</td><td className={`${cell} text-end`}>{i.net != null ? formatNumber(Math.round(i.net * 1.05 * 10) / 10, lang) : "—"}</td><td className={`${cell} text-end`}>{i.vol != null ? formatNumber(Math.round(i.vol * 100) / 100, lang) : "—"}</td></>
                ) : (
                  <><td className={`${cell} text-end`}>{money(i.price)}</td><td className={`${cell} text-end`}>{money(i.sum)}</td></>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            {kind === "packing" ? (
              <tr><td className={cell} colSpan={4}><b>{x.totalPack}</b></td><td className={`${cell} text-end`}>{net ? formatNumber(Math.round(net), lang) : "—"}</td><td className={`${cell} text-end`}>{gross ? formatNumber(Math.round(gross), lang) : "—"}</td><td className={`${cell} text-end`}>{vol ? formatNumber(Math.round(vol * 100) / 100, lang) : "—"}</td></tr>
            ) : (
              <>
                <tr><td className={cell} colSpan={6}>{x.goodsTotal}</td><td className={`${cell} text-end`}>{money(goods)}</td></tr>
                {kind !== "spec" && costs.map(([label, v]) => <tr key={label} data-testid="doc-cost"><td className={cell} colSpan={6}>{label}</td><td className={`${cell} text-end`}>{money(v)}</td></tr>)}
                {kind !== "spec" && <tr className="font-bold"><td className={cell} colSpan={6}>{x.toPay}</td><td className={`${cell} text-end`} data-testid="doc-total">{money(total)}</td></tr>}
              </>
            )}
          </tfoot>
        </table>
      )}
      {kind === "packing" && <p className="text-xs text-slate-500">{x.grossNote}</p>}
      {kind === "proforma" && <p>{x.proformaNote}</p>}
      {kind === "invoice" && <p>{x.invoiceNote.replace("{origin}", countryName(d.seller.country, lang))}</p>}

      <div className="grid gap-6 pt-6 sm:grid-cols-2 print:grid-cols-2">
        {(["seller", "buyer"] as const).map((w) => {
          const s = sig(w);
          const valid = s?.note?.split("|")[2] === hash;
          return (
            <div key={w}>
              <div className="text-xs uppercase text-slate-500">{w === "seller" ? x.seller : x.buyer}</div>
              <div className="mt-8 border-b border-black" />
              <div className="mt-1 text-xs">{s && valid ? x.eSigned.replace("{name}", s.user?.name ?? "—").replace("{date}", new Intl.DateTimeFormat(lang, { dateStyle: "short" }).format(s.createdAt)) : x.signHere}</div>
            </div>
          );
        })}
      </div>
      <p className="break-all font-mono text-[10px] text-slate-400">SHA-256 {hash}</p>
      <p className="text-[11px] text-slate-500">{x.disclaimer}</p>
    </div>
  );
}
