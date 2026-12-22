import { privateMeta } from "@/lib/seo";
import { supplyFor } from "@/lib/lot";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getCart, groupLines } from "@/lib/cart";
import { getCurrentUser } from "@/lib/auth";
import { getRates } from "@/lib/queries";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { PageTitle } from "@/components/site/blocks";
import { CheckoutForm } from "@/components/checkout-form";
import { cartShipping } from "@/lib/cart-landed";
import { cityName } from "@/lib/geo";

export const generateMetadata = privateMeta((d) => d.cart.checkoutTitle);

export default async function CheckoutPage({ params }: PageProps<"/[lang]/cart/checkout">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.cart.checkoutTitle}</PageTitle>
      <Suspense fallback={<div className="h-80" />}><Checkout lang={lang} dict={dict} /></Suspense>
    </div>
  );
}

async function Checkout({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const c = dict.cart;
  const [user, lines, rates] = await Promise.all([getCurrentUser(), getCart(), getRates()]);
  if (!lines.length) redirect(`/${lang}/cart`);
  if (!user || !user.memberships[0]) {
    const next = encodeURIComponent(`/${lang}/cart/checkout`);
    return (
      <div className="border border-navy bg-tile-light p-8">
        <p className="text-lg text-navy">{c.loginToOrder}</p>
        <div className="mt-4 flex gap-3">
          <Link href={`/${lang}/login?next=${next}`} className="bg-brand px-8 py-3 text-white">{dict.site.signIn}</Link>
          <Link href={`/${lang}/register?next=${next}`} className="border border-brand px-8 py-3 text-brand">{dict.site.register}</Link>
        </div>
      </div>
    );
  }
  const company = user.memberships[0].company;
  const all = groupLines(lines, rates);
  if (all.some((g) => g.belowMin)) redirect(`/${lang}/cart`);
  // The same delivery estimate as in the cart, to the city chosen in the header.
  const { ctx, shipping } = await cartShipping(all, rates);
  const l = dict.site.landed;
  const groups = all.map((g) => ({
    key: g.key,
    supplier: g.company.name,
    supplierCountry: countryName(g.company.country, lang),
    own: g.company.id === company.id,
    total: formatMoney(g.total, g.currency, lang),
    discount: g.discount ? c.supplierDiscount.replace("{p}", String(g.discount)) : "",
    payments: g.payments,
    items: g.rows.map((r) => {
      const line = `${t(r.l.product.name, lang)} — ${formatNumber(r.l.quantity, lang)} ${r.l.product.unit} × ${formatMoney(r.price, g.currency, lang)} (${r.incoterm})`;
      const stock = r.l.product.stock;
      const q = Number(r.l.quantity);
      if (stock == null || Number(stock) >= q) return line;
      // Above stock: the rest is made to order, the seller confirms it with the contract.
      const sup = supplyFor(r.l.product, q);
      const when = sup.kind === "months" || sup.kind === "scaleUp" ? c.overStockMonths.replace("{n}", String(sup.months)) : c.overStockAsk;
      return `${line} ⚠ ${c.overStock.replace("{stock}", formatNumber(stock, lang)).replace("{prod}", formatNumber(q - Number(stock), lang)).replace(/\{unit\}/g, r.l.product.unit)} ${when}`;
    }),
    terms: new Set(g.rows.map((r) => String(r.incoterm))).size,
    landed: (() => {
      const sh = ctx ? shipping.get(g.key) : null;
      if (!ctx || !sh) return null;
      return {
        delivery: `${l.cartDelivery.replace("{city}", cityName(ctx.to, lang))}: +${formatMoney(sh.sum, g.currency, lang)}${sh.days ? ` · ${l.days.replace("{n}", String(sh.days))}` : ""}`,
        other: sh.other > 0 ? `${dict.costs.otherShort}: +${formatMoney(sh.other, g.currency, lang)}` : "",
        total: `${l.supplierLanded}: ${formatMoney(g.total + sh.sum + sh.other, g.currency, lang)}`,
        partial: sh.missing ? l.partOnRequest : "",
      };
    })(),
  }));
  // Ship to the city the buyer chose for the prices; the company's own city only when none is chosen.
  const defaultAddress = ctx
    ? [cityName(ctx.to, lang), countryName(ctx.to.country, lang)].join(", ")
    : [company.city, countryName(company.country, lang)].filter(Boolean).join(", ");
  return <CheckoutForm lang={lang} c={c} groups={groups} defaultAddress={defaultAddress} buyer={company.name} note={ctx ? l.estimateNote : ""} />;
}
