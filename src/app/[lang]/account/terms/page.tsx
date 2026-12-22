import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany, formOptions } from "@/lib/seller";
import { saveTerms } from "@/app/actions/terms";
import { OFFERED_PAYMENTS, parseDiscounts } from "@/lib/pricing";
import { weekdayNames } from "@/lib/weekdays";
import { site } from "@/config/site";

type SP = PageProps<"/[lang]/account/terms">["searchParams"];

export default async function TermsPage({ params, searchParams }: PageProps<"/[lang]/account/terms">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="mb-2 text-[30px] leading-tight text-black">{dict.terms.title}</h1>
      <p className="mb-6 text-sm text-muted">{dict.terms.hint}</p>
      <Suspense fallback={<div className="h-96" />}><Form lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

const box = "space-y-4 border border-line bg-white p-5";
const field = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand";
const lbl = "block text-sm font-medium text-slate-700";

async function Form({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: SP }) {
  const [{ company: c }, sp, { countries }] = await Promise.all([requireCompany(lang), searchParams, formOptions(lang)]);
  const t = dict.terms;
  const wd = weekdayNames(lang);
  const disc = parseDiscounts(c.discounts);
  const discRows = [...disc, ...Array.from({ length: Math.max(0, 3 - disc.length) }, () => null)];
  const dayBoxes = (name: string, picked: number[]) => (
    <div className="mt-2 flex flex-wrap gap-2">
      {wd.map((w, i) => (
        <label key={w} className="flex items-center gap-1 border border-line px-2 py-1 text-sm">
          <input type="checkbox" name={name} value={i + 1} defaultChecked={picked.includes(i + 1)} /> {w}
        </label>
      ))}
    </div>
  );
  return (
    <form action={saveTerms} className="space-y-6">
      <input type="hidden" name="lang" value={lang} />
      {sp.saved && <p className="border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">✓ {dict.account.saved}</p>}
      {sp.error && <p className="border border-ymyred bg-red-50 px-4 py-3 text-sm text-ymyred" role="alert">{t.error} ({String(sp.error)})</p>}

      <section className={box}>
        <h2 className="font-semibold">{t.payment}</h2>
        <div className="flex flex-wrap gap-3">
          {/* Not offered today, but the supplier's wish is kept for the day the safe deal opens. */}
          {c.paymentMethods.includes("SAFE_DEAL") && !OFFERED_PAYMENTS.includes("SAFE_DEAL") && <input type="hidden" name="paymentMethods" value="SAFE_DEAL" />}
          {OFFERED_PAYMENTS.map((p) => (
            <label key={p} className="flex items-center gap-2 border border-line px-3 py-2 text-sm">
              <input type="checkbox" name="paymentMethods" value={p} defaultChecked={c.paymentMethods.includes(p)} /> {dict.cart.paymentMethods[p]}
            </label>
          ))}
        </div>
        <label className={`${lbl} max-w-xs`}>{t.deferDays}<input name="deferDays" type="number" min={1} max={365} defaultValue={c.deferDays ?? ""} className={field} /></label>
      </section>

      <section className={box}>
        <h2 className="font-semibold">{t.order}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={lbl}>{t.currency}
            <select name="termsCurrency" defaultValue={c.termsCurrency ?? site.defaultCurrency} className={field}>
              {site.currencies.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className={lbl}>{t.minOrder}<input name="minOrder" type="number" min={0} step="any" defaultValue={c.minOrder?.toString() ?? ""} className={field} /></label>
          <label className={lbl}>{t.freeDeliveryFrom}<input name="freeDeliveryFrom" type="number" min={0} step="any" defaultValue={c.freeDeliveryFrom?.toString() ?? ""} className={field} /></label>
        </div>
        <label className={lbl}>{t.deliveryCost}<input name="deliveryCost" defaultValue={c.deliveryCost ?? ""} placeholder={t.deliveryCostPh} className={field} /></label>
        <div>
          <div className={lbl}>{t.discounts}</div>
          <p className="text-xs text-muted">{t.discountsHint}</p>
          {discRows.map((d, i) => (
            <div key={i} className="mt-2 flex items-center gap-2 text-sm">
              {t.from} <input name="discountFrom" type="number" min={0} step="any" defaultValue={d?.from ?? ""} className="w-36 border border-blue-300 px-2 py-1.5" />
              → <input name="discountPercent" type="number" min={0} max={90} step="any" defaultValue={d?.percent ?? ""} className="w-20 border border-blue-300 px-2 py-1.5" /> %
            </div>
          ))}
        </div>
      </section>

      <section className={box}>
        <h2 className="font-semibold">{t.schedule}</h2>
        <div>
          <div className={lbl}>{t.orderDays}</div>
          {dayBoxes("orderDays", c.orderDays)}
        </div>
        <label className={`${lbl} max-w-xs`}>{t.orderCutoff}<input name="orderCutoff" defaultValue={c.orderCutoff ?? ""} placeholder="14:00" className={field} /></label>
        <div>
          <div className={lbl}>{t.deliveryDays}</div>
          {dayBoxes("deliveryDays", c.deliveryDays)}
        </div>
        <label className={lbl}>{t.regions}
          <select name="deliveryRegions" multiple size={8} defaultValue={c.deliveryRegions} className={field}>
            {countries.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-muted">{t.regionsHint}</span>
        </label>
      </section>

      <section className={box}>
        <h2 className="font-semibold">{t.more}</h2>
        <label className={lbl}>{t.returnPolicy}<textarea name="returnPolicy" rows={3} defaultValue={c.returnPolicy ?? ""} className={field} /></label>
        <label className={lbl}>{t.regularOffer}<textarea name="regularOffer" rows={2} defaultValue={c.regularOffer ?? ""} className={field} /></label>
        <label className={lbl}>{t.awards}<textarea name="awards" rows={2} defaultValue={c.awards.join("\n")} className={field} /><span className="mt-1 block text-xs font-normal text-muted">{t.awardsHint}</span></label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={lbl}>{t.logoUrl}<input name="logoUrl" type="url" defaultValue={c.logoUrl ?? ""} placeholder="https://" className={field} /></label>
          <label className={lbl}>{t.priceFileUrl}<input name="priceFileUrl" type="url" defaultValue={c.priceFileUrl ?? ""} placeholder="https://" className={field} /></label>
          <label className={lbl}>{t.inventorySystem}
            <input name="inventorySystem" list="inv-systems" defaultValue={c.inventorySystem ?? ""} className={field} />
            <datalist id="inv-systems">{["1C", "МойСклад", "SAP", "Oracle NetSuite", "Microsoft Dynamics", "Odoo", "Excel"].map((x) => <option key={x} value={x} />)}</datalist>
          </label>
        </div>
      </section>

      <button className="bg-brand px-10 py-3 text-white hover:bg-[#003eff]">{dict.account.save}</button>
    </form>
  );
}
