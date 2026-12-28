import { ExampleBadge } from "@/components/site/example";
import { urlKey } from "@/lib/slug";
import Link from "next/link";
import type { Metadata } from "next";
import { Fragment, Suspense } from "react";
import { notFound } from "next/navigation";
import { clearCompare, toggleCompare } from "@/app/actions/alerts";
import { compareIds, RecentlyViewed } from "@/components/site/compare-alerts";
import { LevelBadge } from "@/components/site/trust";
import { entryPrice } from "@/lib/alerts";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t as tr, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";

export async function generateMetadata({ params }: PageProps<"/[lang]/compare">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).bx.compare.title, robots: { index: false } };
}

export default async function ComparePage({ params }: PageProps<"/[lang]/compare">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-navy">{dict.bx.compare.title}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-200" />}>
        <Compare lang={lang} dict={dict} />
        <RecentlyViewed lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Compare({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.bx.compare;
  const ids = await compareIds();
  const rows = ids.length ? await db.product.findMany({ where: { id: { in: ids } }, include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } }, reviews: { select: { score: true } } } }) : [];
  const ps = ids.map((i) => rows.find((r) => r.id === i)).filter((r): r is (typeof rows)[number] => !!r);
  if (!ps.length) return <p className="border border-dashed border-line bg-tile-light p-8 text-center text-muted" data-testid="compare-empty">{t.empty} <Link href={`/${lang}/catalog`} className="text-brand underline">{dict.cart.toCatalog}</Link></p>;
  const attrs = (p: (typeof ps)[number]) => (Array.isArray(p.attributes) ? (p.attributes as { key: string; value: string }[]) : []);
  const keys = [...new Set(ps.flatMap((p) => attrs(p).map((a) => a.key)))].slice(0, 30);
  const prices = ps.map((p) => entryPrice(p));
  const cell = "border-b border-line px-3 py-2 align-top";
  const row = (label: string, f: (p: (typeof ps)[number], i: number) => React.ReactNode) => (
    <tr><th className={`${cell} w-44 bg-tile-light text-start text-xs font-medium text-muted`}>{label}</th>{ps.map((p, i) => <td key={p.id} className={cell}>{f(p, i) ?? "—"}</td>)}</tr>
  );
  const pc = dict.catalog;
  return (
    <div className="overflow-x-auto" data-testid="compare-table">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr>
            <th className={`${cell} text-start`}>
              <form action={clearCompare}><input type="hidden" name="lang" value={lang} /><button className="text-xs text-muted hover:text-ymyred">{t.clear}</button></form>
            </th>
            {ps.map((p) => (
              <th key={p.id} className={`${cell} text-start font-normal`}>
                {p.images[0] && <img src={p.images[0]} alt="" className="mb-2 h-24 w-full object-contain" />}
                <Link href={`/${lang}/products/${p.slug}`} className="font-semibold text-navy hover:underline">{tr(p.name, lang)}</Link>
                <form action={toggleCompare} className="mt-1"><input type="hidden" name="lang" value={lang} /><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="back" value={`/${lang}/compare`} /><button className="text-xs text-muted hover:text-ymyred">✕ {t.remove}</button></form>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row(t.price, (p, i) => prices[i] != null ? <b>{formatMoney(prices[i]!, p.currency, lang)} / {p.unit}</b> : null)}
          {row(pc.moq, (p) => `${formatNumber(p.moq, lang)} ${p.unit}`)}
          {row(t.tiers, (p) => p.priceTiers.length > 1 ? p.priceTiers.map((x) => `≥${formatNumber(x.minQty, lang)}: ${formatMoney(x.price, p.currency, lang)}`).join(" · ") : null)}
          {row(t.supplier, (p) => <span className="flex flex-wrap items-center gap-1"><Link href={`/${lang}/companies/${urlKey(p.company)}`} className="hover:underline">{p.company.name}</Link><ExampleBadge of={p.company} dict={dict} /><LevelBadge c={p.company} dict={dict} /></span>)}
          {row(t.origin, (p) => countryName(p.originCountry, lang))}
          {row(pc.lead, (p) => p.leadTimeDays != null ? `${p.leadTimeDays} ${pc.days}` : null)}
          {row(t.stock, (p) => p.stock != null ? `${formatNumber(p.stock, lang)} ${p.unit}` : null)}
          {row(t.capacity, (p) => p.capacityMonth != null ? `${formatNumber(p.capacityMonth, lang)} ${p.unit}` : null)}
          {row(t.incoterms, (p) => p.incoterms.join(", ") || null)}
          {row(t.hs, (p) => p.hsCode ? <Link href={`/${lang}/hs/${p.hsCode.slice(0, 4)}`} className="hover:underline">{p.hsCode}</Link> : null)}
          {row(t.rating, (p) => p.reviews.length ? `★ ${formatNumber(p.reviews.reduce((a, r) => a + r.score, 0) / p.reviews.length, lang)} (${p.reviews.length})` : null)}
          {row(t.certs, (p) => p.certificates.join(", ") || null)}
          {keys.map((k) => <Fragment key={k}>{row(k, (p) => attrs(p).find((a) => a.key === k)?.value)}</Fragment>)}
        </tbody>
      </table>
    </div>
  );
}

