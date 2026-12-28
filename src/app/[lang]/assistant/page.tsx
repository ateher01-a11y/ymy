import { ExampleBadge } from "@/components/site/example";
import { urlKey } from "@/lib/slug";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { sectionMeta, siteBase } from "@/lib/seo";
import { answerRequest } from "@/lib/agent/tools";
import { addToCart } from "@/app/actions/cart";
import { PageTitle, flag } from "@/components/site/blocks";
import { VerifiedBadge } from "@/components/cards";
import { PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/assistant", (d) => d.seo.assistant);

/** The site's own AI assistant: a purchase request in plain words → offers ranked by full delivered price. */
export default async function AssistantPage({ params, searchParams }: PageProps<"/[lang]/assistant">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "assistant");
  const a = dict.assistant;
  return (
    <div className="space-y-8">
      <div>
        <PageLd lang={lang} dict={dict} path="/assistant" name={a.title} description={a.lead} />
        <PageTitle>{copy.h1 ?? `✨ ${a.title}`}</PageTitle>
        <p className="max-w-3xl text-slate-700">{copy.intro ?? a.lead}</p>
      </div>
      {/* The empty form with its examples is prerendered; a request (?q=) and its answer stream in over it. */}
      <Suspense fallback={<Assistant lang={lang} dict={dict} q="" />}>
        <Visitor lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
      <section className="border border-line bg-tile-light/50 p-5 text-sm">
        <h2 className="mb-1 text-lg text-navy">🤖 {a.agentsTitle}</h2>
        <p className="mb-2 text-slate-700">{a.agentsText}</p>
        <p>{a.mcp}: <code className="bg-white px-2 py-0.5" data-testid="mcp-url">{siteBase()}/api/mcp</code></p>
        <Link href={`/${lang}/developers#agents`} className="mt-2 inline-block text-brand hover:underline">{a.more}</Link>
      </section>
    </div>
  );
}

async function Visitor({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/assistant">["searchParams"] }) {
  const sp = await searchParams;
  return <Assistant lang={lang} dict={dict} q={typeof sp.q === "string" ? sp.q.trim().slice(0, 1000) : ""} />;
}

function Assistant({ lang, dict, q }: { lang: Locale; dict: Dictionary; q: string }) {
  const a = dict.assistant;
  return (
    <>
      <form action={`/${lang}/assistant`} className="space-y-3" data-testid="assistant-form">
        <textarea name="q" defaultValue={q} rows={2} required minLength={3} placeholder={a.placeholder} aria-label={a.placeholder} className="w-full border border-blue-300 bg-white px-4 py-3 text-lg outline-none focus:border-brand" />
        <div className="flex flex-wrap items-center gap-3">
          <button className="bg-brand px-8 py-3 text-lg text-white hover:bg-[#003eff]">{a.ask}</button>
          <span className="text-sm text-muted">{a.examples}:</span>
          {a.ex.map((x) => (
            <Link key={x} href={`/${lang}/assistant?q=${encodeURIComponent(x)}`} className="border border-line px-2 py-1 text-sm hover:border-brand">{x}</Link>
          ))}
        </div>
      </form>
      {q && <Results q={q} lang={lang} dict={dict} />}
    </>
  );
}

async function Results({ q, lang, dict }: { q: string; lang: Locale; dict: Dictionary }) {
  await connection();
  const a = dict.assistant;
  const r = await answerRequest(q, { lang, limit: 10 });
  const u = r.understood;
  const chip = (label: string, value: string | null) => (
    <span className="border border-line bg-white px-3 py-1"><span className="text-muted">{label}: </span><b>{value ?? <span className="font-normal text-slate-400">{a.notGiven}</span>}</b></span>
  );
  const fmtDate = (d: string | null) => (d ? new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(new Date(d)) : null);
  const rfqHref = r.rfqDraft.formUrl.replace(siteBase(), "");
  return (
    <div className="space-y-5" data-testid="assistant-results">
      <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="understood">
        <span className="font-medium">{a.understood}:</span>
        {chip(a.product, u.product || null)}
        {chip(a.qty, u.quantity ? `${formatNumber(u.quantity, lang)} ${u.unit ?? ""}` : null)}
        {chip(a.city, u.city?.name ?? null)}
        {chip(a.deadline, fmtDate(u.deadline))}
        <span className="text-xs text-muted">({a.readBy[u.readBy]})</span>
      </div>
      {!u.city && <p className="bg-amber-50 px-3 py-2 text-sm text-amber-800">{a.noCity}</p>}
      {r.offers.length === 0 ? (
        <p className="border border-line p-5">{a.none}</p>
      ) : (
        <>
          <p className="text-sm text-muted">{a.found.replace("{n}", String(r.total))}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-sm" data-testid="offers">
              <thead>
                <tr className="bg-navy text-left text-white">
                  {[a.colOffer, a.colPrice, a.colLot, a.colDelivery, a.colTotal, a.colReady, ""].map((h, i) => <th key={i} className="px-3 py-2 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {r.offers.map((o, i) => (
                  <tr key={o.id} className={`border-b border-line align-top ${i === 0 ? "bg-emerald-50/60" : ""}`}>
                    <td className="px-3 py-3">
                      <Link href={`/${lang}/products/${o.slug}`} className="font-medium text-navy hover:underline">{o.name}</Link>
                      <div className="mt-1 text-xs text-muted">
                        {flag(o.supplier.country)} <Link href={`/${lang}/companies/${urlKey(o.supplier)}`} className="hover:underline">{o.supplier.name}</Link> <ExampleBadge of={{ demo: o.example }} dict={dict} /> {o.supplier.verified && <VerifiedBadge label={dict.catalog.verified} />}
                        {o.supplier.rating ? ` · ★ ${o.supplier.rating}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {o.lot ? formatMoney(o.lot.unitPrice, o.currency, lang) : "—"} <span className="text-xs text-muted">{a.perUnit.replace("{unit}", o.unit)}</span>
                      {o.lot && <div className="text-xs text-muted">{o.lot.incoterm}</div>}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {o.lot ? `${formatNumber(o.lot.quantity, lang)} ${o.unit}` : "—"}
                      {o.lot?.belowMoq && <div className="text-xs text-amber-700">{a.belowMoq.replace("{moq}", formatNumber(o.moq, lang)).replace("{unit}", o.unit)}</div>}
                      {o.lot && <div className="text-xs text-muted">{formatMoney(o.lot.goods, o.currency, lang)}</div>}
                    </td>
                    <td className="px-3 py-3">
                      {o.delivery ? (
                        <>
                          {o.delivery.mode} · {formatNumber(o.delivery.distanceKm, lang)} km
                          <div className="text-xs text-muted">{o.delivery.from} → {o.delivery.to}</div>
                          {o.landed && <div className="text-xs text-muted">+ {formatMoney(o.landed.extraCosts, o.landed.currency, lang)}</div>}
                        </>
                      ) : "—"}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap" data-testid="offer-total">
                      {o.landed ? (
                        <>
                          <b className="text-[16px] text-emerald-800">{formatMoney(o.landed.total, o.landed.currency, lang)}</b>
                          <div className="text-xs text-muted">{formatMoney(o.landed.perUnit, o.landed.currency, lang)} {a.perUnit.replace("{unit}", o.unit)}</div>
                        </>
                      ) : "—"}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {o.readyBy ? fmtDate(o.readyBy) : "—"}
                      {o.landed && <div className="text-xs text-muted">{a.inDays.replace("{n}", String(o.landed.days))}</div>}
                      {o.meetsDeadline === true && <div className="text-xs font-medium text-emerald-700">✓ {a.meets}</div>}
                      {o.meetsDeadline === false && <div className="text-xs font-medium text-red-700">{a.late}</div>}
                    </td>
                    <td className="px-3 py-3">
                      <form action={addToCart} className="flex flex-col gap-1">
                        <input type="hidden" name="productId" value={o.id} />
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="quantity" value={o.lot?.quantity ?? o.moq} />
                        <button className="bg-brand px-3 py-1.5 text-white hover:bg-[#003eff]">{a.toCart}</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">{a.estimate}</p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 border border-line p-4">
        <Link href={rfqHref} className="border border-brand px-4 py-2 text-brand hover:bg-brand hover:text-white" data-testid="assistant-rfq">{a.rfq}</Link>
        <span className="text-sm text-muted">{a.rfqHint}</span>
      </div>
    </div>
  );
}
