import { privateMeta } from "@/lib/seo";
import { supplyFor } from "@/lib/lot";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getCart, groupLines } from "@/lib/cart";
import { getCurrentUser } from "@/lib/auth";
import { unitLabel } from "@/components/site/landed";
import { getDestination } from "@/lib/delivery";
import { cityName } from "@/lib/geo";
import { getRates } from "@/lib/queries";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { PageTitle } from "@/components/site/blocks";
import { CheckoutForm } from "@/components/checkout-form";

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
  const groups = all.map((g) => ({
    key: g.key,
    supplier: g.company.name,
    supplierCountry: countryName(g.company.country, lang),
    own: g.company.id === company.id,
    total: formatMoney(g.total, g.currency, lang),
    discount: g.discount ? c.supplierDiscount.replace("{p}", String(g.discount)) : "",
    payments: g.payments,
    items: g.rows.map((r) => {
      const line = `${t(r.l.product.name, lang)} — ${formatNumber(r.l.quantity, lang)} ${unitLabel(r.l.product.unit, dict)} × ${formatMoney(r.price, g.currency, lang)} (${r.incoterm})`;
      const stock = r.l.product.stock;
      const q = Number(r.l.quantity);
      if (stock == null || Number(stock) >= q) return line;
      // Above stock: the rest is made to order, the seller confirms it with the contract.
      const sup = supplyFor(r.l.product, q);
      const when = sup.kind === "months" || sup.kind === "scaleUp" ? c.overStockMonths.replace("{n}", String(sup.months)) : c.overStockAsk;
      return `${line} ⚠ ${c.overStock.replace("{stock}", formatNumber(stock, lang)).replace("{prod}", formatNumber(q - Number(stock), lang)).replace(/\{unit\}/g, unitLabel(r.l.product.unit, dict))} ${when}`;
    }),
    // Each delivery term becomes its own contract: shown before the order is placed, with the same sums.
    contracts: [...new Set(g.rows.map((r) => String(r.incoterm)))].map((term) => ({ term, total: formatMoney(Math.round(g.rows.filter((r) => String(r.incoterm) === term).reduce((a, r) => a + r.total, 0) * 100) / 100, g.currency, lang) })),
  }));
  // The city the prices were counted for, else the company's own.
  const dest = await getDestination();
  const defaultAddress = dest ? [cityName(dest, lang), countryName(dest.country, lang)].join(", ") : [company.city, countryName(company.country, lang)].filter(Boolean).join(", ");
  return <CheckoutForm lang={lang} c={c} contractsLabel={dict.launch.contracts} groups={groups} defaultAddress={defaultAddress} buyer={company.name} />;
}
