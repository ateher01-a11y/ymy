import { privateMeta } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createFreightTender } from "@/app/actions/freight-tender";
import { db } from "@/lib/db";
import { CITIES, cityName, originCity } from "@/lib/geo";
import { getDictionary, hasLocale, t as tr, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { requireCompany, formOptions } from "@/lib/seller";

export const generateMetadata = privateMeta((d) => d.bx.ft.create);

export default async function NewTenderPage({ params, searchParams }: PageProps<"/[lang]/freight/tenders/new">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/${lang}/freight/tenders`} className="text-sm text-brand">← {dict.bx.ft.title}</Link>
      <h1 className="mb-2 mt-2 text-[30px] leading-tight text-black">{dict.bx.ft.create}</h1>
      <p className="mb-6 text-sm text-muted">{dict.bx.ft.createHint}</p>
      <Suspense fallback={<div className="h-96" />}><Form lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Form({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/freight/tenders/new">["searchParams"] }) {
  const [{ company }, sp, rates, { countries }] = await Promise.all([requireCompany(lang), searchParams, getRates(), formOptions(lang)]);
  const f = dict.bx.ft;
  const dealId = typeof sp.deal === "string" ? sp.deal : "";
  const deal = dealId ? await db.deal.findFirst({ where: { id: dealId, OR: [{ buyerId: company.id }, { sellerId: company.id }] }, include: { seller: true, buyer: true, items: { include: { product: { select: { unitWeightKg: true, unitVolumeM3: true } } } }, rfq: true } }) : null;
  // From a deal: the route goes from the seller's city to the buyer's, the cargo and its weight from the items.
  const from = deal ? originCity(deal.seller.country, deal.seller.city) : null;
  const to = deal ? originCity(deal.buyer.country, deal.buyer.city) : null;
  const kg = deal?.items.reduce((a, i) => a + (i.unit === "t" ? Number(i.quantity) * 1000 : i.unit === "kg" ? Number(i.quantity) : i.product?.unitWeightKg != null ? Number(i.product.unitWeightKg) * Number(i.quantity) : 0), 0) ?? 0;
  const m3 = deal?.items.reduce((a, i) => a + (i.product?.unitVolumeM3 != null ? Number(i.product.unitVolumeM3) * Number(i.quantity) : 0), 0) ?? 0;
  const cargo = deal ? (deal.items.map((i) => tr(i.name, lang)).join(", ").slice(0, 280) || deal.rfq?.title || "") : "";
  const input = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm";
  const cities = [...CITIES].sort((a, b) => cityName(a, lang).localeCompare(cityName(b, lang), lang));
  return (
    <form action={createFreightTender} className="space-y-4 border border-line p-6" data-testid="ft-form">
      <input type="hidden" name="lang" value={lang} />
      {deal && <input type="hidden" name="dealId" value={deal.id} />}
      <input type="hidden" name="back" value={`/${lang}/freight/tenders/new${deal ? `?deal=${deal.id}` : ""}`} />
      {sp.err && <p className="bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{f.formError}</p>}
      {deal && <p className="bg-tile-light px-3 py-2 text-sm">{f.fromDeal} <Link href={`/${lang}/deals/${deal.id}`} className="text-brand">{deal.id.slice(-6).toUpperCase()}</Link> · {deal.seller.name} → {deal.buyer.name}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">{f.from}
          <select name="origin" defaultValue={from?.id ?? ""} required className={input} data-testid="ft-origin">
            <option value="">—</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{cityName(c, lang)}{c.port ? " ⚓" : ""} · {countryName(c.country, lang)}</option>)}
          </select>
        </label>
        <label className="block text-sm">{f.to}
          <select name="destination" defaultValue={to?.id ?? ""} required className={input} data-testid="ft-dest">
            <option value="">—</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{cityName(c, lang)}{c.port ? " ⚓" : ""} · {countryName(c.country, lang)}</option>)}
          </select>
        </label>
      </div>
      <input type="hidden" name="originCountry" value={from?.country ?? ""} />
      <input type="hidden" name="destCountry" value={to?.country ?? ""} />
      <p className="text-xs text-muted">{f.cityHint.replace("{n}", String(CITIES.length))}</p>
      <label className="block text-sm">{f.cargo}<input name="cargo" required defaultValue={cargo} className={input} data-testid="ft-cargo" /></label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm">{f.weight}<input name="weightT" type="number" min="0" step="any" defaultValue={kg ? (Math.round(kg / 100) / 10).toString() : ""} className={input} data-testid="ft-weight" /></label>
        <label className="block text-sm">{f.volume}<input name="volumeM3" type="number" min="0" step="any" defaultValue={m3 ? (Math.round(m3 * 10) / 10).toString() : ""} className={input} /></label>
        <label className="block text-sm">{f.containers}<input name="containers" type="number" min="0" step="1" className={input} /></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm">{f.mode}<select name="mode" defaultValue="" className={input}><option value="">{f.anyMode}</option>{(["SEA", "RAIL", "AIR", "ROAD", "MULTIMODAL"] as const).map((m) => <option key={m} value={m}>{dict.bx.track.modes[m as keyof typeof dict.bx.track.modes] ?? f.multimodal}</option>)}</select></label>
        <label className="block text-sm">{f.ready}<input name="readyDate" type="date" className={input} /></label>
        <label className="block text-sm">{f.days}<select name="days" defaultValue="3" className={input}>{[1, 2, 3, 5, 7, 14].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">{f.currency}<select name="currency" defaultValue={deal?.currency ?? "USD"} className={input}>{Object.keys(rates).sort().map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="block text-sm">{f.maxPrice}<input name="maxPrice" type="number" min="0" step="any" className={input} /></label>
      </div>
      <label className="block text-sm">{f.note}<textarea name="note" rows={3} className={input} /></label>
      <button className="bg-brand px-6 py-2.5 text-white" data-testid="ft-submit">{f.publish}</button>
      <p className="text-xs text-muted">{f.publishHint}</p>
      <datalist id="countries">{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</datalist>
    </form>
  );
}
