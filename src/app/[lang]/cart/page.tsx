import { ExampleBadge } from "@/components/site/example";
import { supplyFor } from "@/lib/lot";
import { urlKey } from "@/lib/slug";
import { privateMeta } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getCart, groupLines } from "@/lib/cart";
import { getRates } from "@/lib/queries";
import { clearCart, updateCart } from "@/app/actions/cart";
import { convert as convertTo, countryName, formatMoney, formatNumber } from "@/lib/money";
import { PageTitle, flag } from "@/components/site/blocks";
import { VerifiedBadge } from "@/components/cards";
import { deliveryContext, estimateDelivery } from "@/lib/delivery";
import { costContext, productSheet } from "@/lib/landed-cost-server";
import { getDuty } from "@/lib/duties-server";
import { cityName } from "@/lib/geo";

export const generateMetadata = privateMeta((d) => d.cart.title);

export default async function CartPage({ params, searchParams }: PageProps<"/[lang]/cart">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.cart.title}</PageTitle>
      <Suspense fallback={null}><Repeated sp={searchParams} text={dict.cart.repeated} /></Suspense>
      <Suspense fallback={<div className="h-80" />}><Cart lang={lang} dict={dict} /></Suspense>
    </div>
  );
}

async function Repeated({ sp, text }: { sp: Promise<Record<string, string | string[] | undefined>>; text: string }) {
  return (await sp).repeat ? <p className="mb-4 border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm text-emerald-800" data-testid="repeated">{text}</p> : null;
}

async function Cart({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const c = dict.cart;
  const [lines, rates] = await Promise.all([getCart(), getRates()]);
  if (!lines.length) {
    return (
      <div className="border border-dashed border-line bg-tile-light p-10 text-center">
        <p className="text-lg text-muted">{c.empty}</p>
        <Link href={`/${lang}/catalog`} className="mt-4 inline-block bg-brand px-8 py-3 text-white hover:bg-[#003eff]">{c.toCatalog}</Link>
        <p className="mt-4 text-sm"><Link href={`/${lang}/cart/quick`} className="text-brand hover:underline" data-testid="quick-link">{dict.bx.quick.link} →</Link></p>
      </div>
    );
  }
  const groups = groupLines(lines, rates);
  const blocked = groups.some((g) => g.belowMin);
  const totals = new Map<string, number>();
  for (const g of groups) totals.set(g.currency, (totals.get(g.currency) ?? 0) + g.total);
  // Delivery to the buyer's region, estimated per supplier order (informative; the deal fixes the real cost).
  const ctx = await deliveryContext();
  const l = dict.site.landed;
  const cc = await costContext();
  const duties = new Map(ctx ? await Promise.all(groups.flatMap((g) => g.rows.map(async (r) => [r.l.product.id, await getDuty(ctx.to.country, r.l.product.originCountry, r.l.product.hsCode)] as const))) : []);
  const shipping = new Map(groups.map((g) => {
    if (!ctx) return [g.key, null] as const;
    let sum = 0, other = 0, days = 0, missing = false;
    for (const row of g.rows) {
      const line = row.l;
      const e = estimateDelivery(line.product, ctx.to, ctx.rates, ctx.offers, ctx.card, Number(line.quantity));
      if (!e) { missing = true; continue; }
      // Full cost of the line on its Incoterms: the buyer's freight, then insurance, customs, bank and documents.
      const sh = productSheet(line.product, { goods: row.total, incoterm: row.incoterm, e, duty: duties.get(line.product.id) ?? null, rates: ctx.rates, cc, supply: supplyFor(line.product, Number(line.quantity)) });
      const freight = sh.lines.filter((x) => x.group === "transport" && x.payer === "buyer").reduce((a, x) => a + (x.amount ?? 0), 0);
      sum += convertTo(freight, e.currency, g.currency, rates);
      other += convertTo(sh.buyerExtra - freight, e.currency, g.currency, rates);
      days = Math.max(days, e.days);
    }
    return [g.key, { sum: Math.round(sum * 100) / 100, other: Math.round(other * 100) / 100, days, missing }] as const;
  }));
  const landedTotals = new Map<string, number>();
  for (const g of groups) landedTotals.set(g.currency, (landedTotals.get(g.currency) ?? 0) + g.total + (shipping.get(g.key)?.sum ?? 0) + (shipping.get(g.key)?.other ?? 0));

  return (
    <form action={updateCart} className="space-y-8">
      <input type="hidden" name="lang" value={lang} />
      <p className="text-sm text-muted">{c.hint}</p>
      {groups.map((g) => (
        <section key={g.key} className="border border-line" data-testid="cart-group">
          <header className="flex flex-wrap items-center gap-3 bg-tile-light px-5 py-3">
            <span className="text-sm text-muted">{dict.site.card.supplier}:</span>
            <Link href={`/${lang}/companies/${urlKey(g.company)}`} className="font-bold text-navy hover:underline">{g.company.name}</Link>
            <ExampleBadge of={g.company} dict={dict} />
            <span className="text-sm text-muted">{flag(g.company.country)} {countryName(g.company.country, lang)}</span>
            {g.company.verified && <VerifiedBadge label={dict.catalog.verified} />}
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-start text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-5 py-2 text-start font-normal">{c.product}</th>
                  <th className="px-3 py-2 text-end font-normal">{c.price}</th>
                  <th className="px-3 py-2 text-start font-normal">{c.quantity}</th>
                  <th className="px-3 py-2 text-start font-normal">Incoterms</th>
                  <th className="px-3 py-2 text-end font-normal">{c.sum}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {g.rows.map(({ l, u, incoterm }) => (
                  <tr key={l.id} className="border-b border-line last:border-0" data-testid="cart-line">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center bg-tile-light text-2xl">
                          {l.product.images[0] ? <img src={l.product.images[0]} alt="" className="max-h-full max-w-full object-contain" /> : l.product.category.icon}
                        </span>
                        <span>
                          <Link href={`/${lang}/products/${l.product.slug}`} className="font-medium hover:text-brand">{t(l.product.name, lang)}</Link>
                          <span className="block text-xs text-muted">{c.moq}: {formatNumber(l.product.moq, lang)} {l.product.unit}{l.product.sku ? ` · ${l.product.sku}` : ""}</span>
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-end">
                      <b>{formatMoney(u.price, g.currency, lang)}</b>
                      {u.promo && <span className="block text-xs text-slate-400 line-through">{formatMoney(u.base, g.currency, lang)}</span>}
                    </td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2">
                        <input name={`qty_${l.id}`} type="number" min={Number(l.product.moq)} step="any" defaultValue={Number(l.quantity)} className="w-28 border border-blue-300 px-2 py-1.5" aria-label={c.quantity} />
                        <span className="text-muted">{l.product.unit}</span>
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <select name={`inc_${l.id}`} defaultValue={incoterm} className="border border-blue-300 bg-white px-2 py-1.5">
                        {l.product.incoterms.map((i) => <option key={i}>{i}</option>)}
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-end font-bold">{formatMoney(u.price * Number(l.quantity), g.currency, lang)}</td>
                    <td className="px-3 py-3 text-end">
                      <button name="remove" value={l.id} className="text-xs text-muted hover:text-ymyred">{c.remove}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="space-y-1 border-t border-line px-5 py-3 text-end text-sm">
            {g.discount > 0 && (
              <div className="text-emerald-700" data-testid="supplier-discount">
                {c.supplierDiscount.replace("{p}", String(g.discount))}: −{formatMoney(g.gross - g.total, g.currency, lang)}
              </div>
            )}
            <div>{c.supplierTotal}: <b className="text-base">{formatMoney(g.total, g.currency, lang)}</b></div>
            {ctx && (() => {
              const sh = shipping.get(g.key)!;
              return (
                <div className="text-emerald-800" data-testid="cart-delivery">
                  {l.cartDelivery.replace("{city}", cityName(ctx.to, lang))}: +{formatMoney(sh.sum, g.currency, lang)}{sh.days ? ` · ${l.days.replace("{n}", String(sh.days))}` : ""}
                  {sh.missing && <span className="block text-xs text-muted">{l.partOnRequest}</span>}
                  {sh.other > 0 && <div data-testid="cart-other">{dict.costs.otherShort}: +{formatMoney(sh.other, g.currency, lang)}</div>}
                  <div>{l.supplierLanded}: <b className="text-base">{formatMoney(g.total + sh.sum + sh.other, g.currency, lang)}</b></div>
                </div>
              );
            })()}
            {g.belowMin && (
              <div className="text-ymyred" data-testid="below-min">
                {c.belowMin.replace("{min}", formatMoney(g.minOrder, g.currency, lang)).replace("{left}", formatMoney(g.minOrder - g.gross, g.currency, lang))}
              </div>
            )}
          </footer>
        </section>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-navy bg-tile-light px-6 py-5">
        <div>
          <div className="text-sm text-muted">{c.total} ({groups.length} {c.orders})</div>
          <div className="text-2xl font-bold" data-testid="cart-total">
            {[...totals.entries()].map(([cur, sum]) => formatMoney(sum, cur, lang)).join(" + ")}
          </div>
          {ctx && (
            <div className="mt-1 text-sm text-emerald-800" data-testid="cart-landed-total">
              {l.totalLanded.replace("{city}", cityName(ctx.to, lang))}: <b>{[...landedTotals.entries()].map(([cur, sum]) => formatMoney(sum, cur, lang)).join(" + ")}</b>
              <span className="block text-xs text-muted">{l.estimateNote}</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/${lang}/cart/quick#lists`} className="px-2 text-sm text-brand hover:underline">{dict.bx.quick.lists}</Link>
          <Link href={`/${lang}/finance`} className="px-2 text-sm text-brand hover:underline">{dict.bx.finance.cartLink}</Link>
          <button formAction={clearCart} className="px-4 py-3 text-sm text-muted hover:text-ymyred">{c.clear}</button>
          <button className="border border-brand bg-white px-6 py-3 text-brand hover:bg-brand hover:text-white">{c.recalc}</button>
          {blocked ? (
            <span className="cursor-not-allowed bg-slate-300 px-8 py-3 text-white" title={c.errors.minOrder}>{c.checkout}</span>
          ) : (
            <Link href={`/${lang}/cart/checkout`} className="bg-brand px-8 py-3 text-white hover:bg-[#003eff]">{c.checkout}</Link>
          )}
        </div>
      </div>
    </form>
  );
}
