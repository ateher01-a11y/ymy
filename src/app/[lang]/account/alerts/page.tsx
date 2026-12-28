import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { deletePriceAlert, deleteSearch } from "@/app/actions/alerts";
import { entryPrice } from "@/lib/alerts";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t as tr, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { requireCompany } from "@/lib/seller";

export default async function AlertsPage({ params }: PageProps<"/[lang]/account/alerts">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="text-2xl font-bold">{dict.bx.alerts.title}</h1>
      <p className="mb-6 mt-1 text-slate-600">{dict.bx.alerts.intro}</p>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Alerts lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const card = "rounded-lg border border-slate-200 bg-white p-5";

async function Alerts({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company } = await requireCompany(lang);
  const t = dict.bx.alerts;
  const [searches, alerts] = await Promise.all([
    db.savedSearch.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" } }),
    db.priceAlert.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" } }),
  ]);
  const products = await db.product.findMany({ where: { id: { in: alerts.map((a) => a.productId) } }, include: { priceTiers: true } });
  const del = (action: (fd: FormData) => Promise<void>, id: string) => (
    <form action={action}><input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={id} /><button className="text-xs text-red-700 hover:underline">{t.del}</button></form>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className={card} data-testid="saved-searches">
        <h2 className="mb-1 font-semibold">{t.searches}</h2>
        <p className="mb-3 text-xs text-slate-500">{t.searchesHint}</p>
        {searches.length === 0 && <p className="text-sm text-slate-500">{t.noSearches} <Link href={`/${lang}/catalog`} className="text-blue-700 underline">{dict.cart.toCatalog}</Link></p>}
        {searches.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm">
            <span><Link href={`/${lang}/catalog?${s.query}`} className="font-medium text-blue-700 hover:underline">{s.name}</Link> <span className="text-xs text-slate-500">· {t.found.replace("{n}", String(s.lastCount))}</span></span>
            {del(deleteSearch, s.id)}
          </div>
        ))}
      </section>
      <section className={card} data-testid="price-alerts">
        <h2 className="mb-1 font-semibold">{t.prices}</h2>
        <p className="mb-3 text-xs text-slate-500">{t.pricesHint}</p>
        {alerts.length === 0 && <p className="text-sm text-slate-500">{t.noPrices}</p>}
        {alerts.map((a) => {
          const p = products.find((x) => x.id === a.productId);
          const now = p ? entryPrice(p) : null;
          return (
            <div key={a.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm">
              <span>
                {p ? <Link href={`/${lang}/products/${p.slug}`} className="font-medium text-blue-700 hover:underline">{tr(p.name, lang)}</Link> : "—"}
                <span className="block text-xs text-slate-500">{t.targetLine.replace("{target}", formatMoney(a.targetPrice, a.currency, lang)).replace("{now}", p && now != null ? formatMoney(now, p.currency, lang) : "—")}{a.firedAt ? ` · ✓ ${t.fired}` : ""}</span>
              </span>
              {del(deletePriceAlert, a.id)}
            </div>
          );
        })}
      </section>
    </div>
  );
}
