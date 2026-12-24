"use client";

import { keepValues } from "@/components/use-keep-form";
import { useActionState, useState } from "react";
import { saveProduct } from "@/app/actions/products";
import type { Dictionary } from "@/lib/i18n";
import { type CategoryOption, CategoryPicker } from "@/components/category-picker";

type P = Dictionary["productForm"];

export type ProductFormValues = {
  id?: string;
  name: string;
  description: string;
  brand: string;
  categoryId: string;
  originCountry: string;
  unit: string;
  currency: string;
  moq: string;
  leadTimeDays: string;
  sku: string;
  stock: string;
  promoPercent: string;
  promoUntil: string;
  unitWeightKg?: string;
  unitVolumeM3?: string;
  hsCode?: string;
  cargoClass?: string;
  capacityMonth?: string;
  capacityMaxMonth?: string;
  capacityRampDays?: string;
  incoterms: string[];
  tiers: { minQty: string; price: string }[];
  attributes: { key: string; value: string }[];
  certificates: string;
  images?: string;
  published: boolean;
};

const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none";
const label = "block text-sm font-medium text-slate-700";
const INCOTERMS = ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"];
const UNITS = ["pcs", "t", "kg", "m", "m2", "m3", "l", "set", "pallet", "TEU"];

export function ProductForm({
  lang, t, values, categories, picker, countries, currencies, unitLabels = {},
}: {
  lang: string;
  t: P;
  values: ProductFormValues;
  categories: CategoryOption[];
  picker: { ph: string; none: string };
  countries: { code: string; name: string }[];
  currencies: readonly string[];
  unitLabels?: Record<string, string>;
}) {
  const [state, action, pending] = useActionState(saveProduct, {});
  const [tiers, setTiers] = useState(values.tiers.length ? values.tiers : [{ minQty: "", price: "" }]);
  const [attrs, setAttrs] = useState(values.attributes.length ? values.attributes : [{ key: "", value: "" }]);

  // The goods picked know their HS code and usual unit: an empty code is filled in, the unit only for a new product.
  const fillFrom = (o: CategoryOption, el: HTMLInputElement) => {
    const field = (n: string) => el.form?.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | null;
    const hs = field("hsCode");
    if (hs && !hs.value && o.hs) hs.value = o.hs;
    const unit = field("unit");
    if (unit && !values.id && o.unit) unit.value = o.unit;
  };

  return (
    <form onSubmit={keepValues(action)} className="space-y-6">
      <input type="hidden" name="lang" value={lang} />
      {values.id && <input type="hidden" name="productId" value={values.id} />}
      {state.error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {t.errors[state.error]}
          {state.issues && state.issues.length > 0 && <span className="block text-xs">({state.issues.join(", ")})</span>}
        </p>
      )}

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">{t.basics}</h2>
        <label className={label}>
          {t.name}
          <input name="name" required minLength={2} defaultValue={values.name} className={input} />
          <span className="mt-1 block text-xs font-normal text-slate-500">{t.langHint}</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            {t.category}
            <CategoryPicker name="categoryId" required options={categories} defaultValue={values.categoryId} placeholder={picker.ph} empty={picker.none} className={input} onPick={fillFrom} />
          </label>
          <label className={label}>
            {t.brand}
            <input name="brand" defaultValue={values.brand} className={input} />
          </label>
        </div>
        <label className={label}>
          {t.description}
          <textarea name="description" rows={4} defaultValue={values.description} className={input} />
        </label>
        <label className={label}>
          {t.images}
          <textarea name="images" rows={3} defaultValue={values.images} placeholder="https://example.com/photo-1.jpg" className={`${input} font-mono text-xs`} data-testid="images" />
          <span className="mt-1 block text-xs font-normal text-slate-500">{t.imagesHint}</span>
        </label>
      </section>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">{t.terms}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={label}>
            {t.origin}
            <select name="originCountry" required defaultValue={values.originCountry} className={input}>
              <option value="" disabled>—</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <label className={label}>
            {t.unit}
            <select name="unit" defaultValue={values.unit} className={input}>
              {UNITS.map((u) => <option key={u} value={u}>{unitLabels[u] ?? u}</option>)}
            </select>
          </label>
          <label className={label}>
            {t.unitWeight}
            <input name="unitWeightKg" type="number" min="0" step="any" defaultValue={values.unitWeightKg} className={input} />
            <span className="text-xs font-normal text-slate-500">{t.unitWeightHint}</span>
          </label>
          <label className={label}>
            {t.unitVolume}
            <input name="unitVolumeM3" type="number" min="0" step="any" defaultValue={values.unitVolumeM3} className={input} />
            <span className="text-xs font-normal text-slate-500">{t.unitVolumeHint}</span>
          </label>
          <label className={label}>
            {t.currency}
            <select name="currency" defaultValue={values.currency} className={input}>
              {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className={label}>
            {t.moq}
            <input name="moq" type="number" min="0" step="any" required defaultValue={values.moq} className={input} />
          </label>
          <label className={label}>
            {t.leadTime}
            <input name="leadTimeDays" type="number" min="0" defaultValue={values.leadTimeDays} className={input} />
          </label>
          <label className={label}>
            {t.hsCode}
            <input name="hsCode" inputMode="numeric" pattern="[0-9]{4,10}" maxLength={10} defaultValue={values.hsCode} className={input} />
            <span className="text-xs font-normal text-slate-500">{t.hsCodeHint}</span>
          </label>
          <label className={label}>
            {t.cargoClass}
            <select name="cargoClass" defaultValue={values.cargoClass ?? ""} className={input} data-testid="cargo-class">
              <option value="">{t.cargoAuto}</option>
              {(["GENERAL", "DANGEROUS", "REEFER", "OVERSIZE"] as const).map((c) => <option key={c} value={c}>{t.cargoClasses[c]}</option>)}
            </select>
          </label>
          <label className={label}>
            {t.capacityMonth}
            <input name="capacityMonth" type="number" min="0" step="any" defaultValue={values.capacityMonth} className={input} />
            <span className="text-xs font-normal text-slate-500">{t.capacityMonthHint}</span>
          </label>
          <label className={label}>
            {t.capacityMax}
            <input name="capacityMaxMonth" type="number" min="0" step="any" defaultValue={values.capacityMaxMonth} className={input} />
          </label>
          <label className={label}>
            {t.capacityRamp}
            <input name="capacityRampDays" type="number" min="0" max="1000" defaultValue={values.capacityRampDays} className={input} />
          </label>
          <label className={label}>
            {t.sku}
            <input name="sku" maxLength={100} defaultValue={values.sku} className={input} />
          </label>
          <label className={label}>
            {t.stock}
            <input name="stock" type="number" min="0" step="any" defaultValue={values.stock} className={input} />
          </label>
        </div>
        <fieldset>
          <legend className={label}>{t.incoterms}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {INCOTERMS.map((i) => (
              <label key={i} className="flex items-center gap-1.5 rounded border border-slate-300 px-2 py-1 text-sm">
                <input type="checkbox" name="incoterms" value={i} defaultChecked={values.incoterms.includes(i)} />
                {i}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">{t.incotermsHint}</p>
        </fieldset>
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">{t.prices}</h2>
        <p className="text-xs text-slate-500">{t.pricesHint}</p>
        {tiers.map((tier, i) => (
          <div key={i} className="flex items-end gap-3">
            <label className={`${label} flex-1`}>
              {t.fromQty}
              <input name="tierQty" type="number" min="0" step="any" defaultValue={tier.minQty} className={input} />
            </label>
            <label className={`${label} flex-1`}>
              {t.price}
              <input name="tierPrice" type="number" min="0" step="any" defaultValue={tier.price} className={input} />
            </label>
            <button type="button" aria-label={t.remove} onClick={() => setTiers(tiers.filter((_, j) => j !== i))} className="mb-1 rounded px-2 py-1.5 text-slate-500 hover:bg-slate-100">✕</button>
          </div>
        ))}
        <button type="button" onClick={() => setTiers([...tiers, { minQty: "", price: "" }])} className="text-sm font-medium text-blue-700">+ {t.addTier}</button>
      </section>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">{t.promo}</h2>
        <p className="text-xs text-slate-500">{t.promoHint}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            {t.promoPercent}
            <input name="promoPercent" type="number" min={1} max={90} defaultValue={values.promoPercent} className={input} />
          </label>
          <label className={label}>
            {t.promoUntil}
            <input name="promoUntil" type="date" defaultValue={values.promoUntil} className={input} />
          </label>
        </div>
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">{t.attributes}</h2>
        <p className="text-xs text-slate-500">{t.attributesHint}</p>
        {attrs.map((a, i) => (
          <div key={i} className="flex items-end gap-3">
            <label className={`${label} flex-1`}>
              {t.attrKey}
              <input name="attrKey" defaultValue={a.key} className={input} />
            </label>
            <label className={`${label} flex-1`}>
              {t.attrValue}
              <input name="attrValue" defaultValue={a.value} className={input} />
            </label>
            <button type="button" aria-label={t.remove} onClick={() => setAttrs(attrs.filter((_, j) => j !== i))} className="mb-1 rounded px-2 py-1.5 text-slate-500 hover:bg-slate-100">✕</button>
          </div>
        ))}
        <button type="button" onClick={() => setAttrs([...attrs, { key: "", value: "" }])} className="text-sm font-medium text-blue-700">+ {t.addAttribute}</button>
        <label className={label}>
          {t.certificates}
          <input name="certificates" defaultValue={values.certificates} placeholder="ISO 9001, CE, REACH" className={input} />
        </label>
      </section>

      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="published" defaultChecked={values.published} /> {t.published}
        </label>
        <button disabled={pending} className="ms-auto rounded-md bg-blue-700 px-5 py-2.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
          {t.save}
        </button>
      </div>
    </form>
  );
}
