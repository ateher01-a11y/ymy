"use client";

import { OFFERED_PAYMENTS } from "@/lib/pricing";
import { keepValues } from "@/components/use-keep-form";
import { useActionState, useState } from "react";
import { createRfq, submitBid } from "@/app/actions/rfq";
import type { Dictionary } from "@/lib/i18n";
import { type CategoryOption, CategoryPicker } from "@/components/category-picker";

type R = Dictionary["rfqForm"];
const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none";
const label = "block text-sm font-medium text-slate-700";
const INCOTERMS = ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"];
const UNITS = ["t", "kg", "pcs", "m", "m2", "m3", "l", "set", "pallet", "TEU"];
const MODES = ["SEA", "RAIL", "AIR", "ROAD", "MULTIMODAL"];
type Opt = { code: string; name: string };

function ErrorBox({ t, state }: { t: R; state: { error?: keyof R["errors"]; issues?: string[] } }) {
  if (!state.error) return null;
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {t.errors[state.error]}
      {state.issues && state.issues.length > 0 && <span className="block text-xs">({state.issues.join(", ")})</span>}
    </p>
  );
}

export function RfqForm({
  lang, t, formats, categories, picker, countries, currencies, initial, payments, deliveryBy,
}: {
  lang: string;
  t: R;
  formats: Record<string, string>;
  payments: Record<string, string>;
  deliveryBy: Record<string, string>;
  categories: CategoryOption[];
  picker: { ph: string; none: string };
  countries: Opt[];
  currencies: readonly string[];
  initial: { title: string; categoryId: string; productId?: string; quantity: string; unit: string; destCountry: string; currency: string; destination?: string; description?: string };
}) {
  const [state, action, pending] = useActionState(createRfq, {});
  const [items, setItems] = useState<number[]>([]);
  const [format, setFormat] = useState("SEALED");
  const [docs, setDocs] = useState<number[]>([0]);
  const [seq, setSeq] = useState(1);
  const next = () => { setSeq(seq + 1); return seq; };
  return (
    <form onSubmit={keepValues(action)} className="space-y-5 border border-line bg-white p-6">
      <input type="hidden" name="lang" value={lang} />
      {initial.productId && <input type="hidden" name="productId" value={initial.productId} />}
      <ErrorBox t={t} state={state} />
      <label className={label}>
        {t.title}
        <input name="title" required minLength={5} defaultValue={initial.title} placeholder={t.titlePh} className={input} />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={label}>
          {t.category}
          <CategoryPicker name="categoryId" options={categories} defaultValue={initial.categoryId} placeholder={picker.ph} empty={picker.none} className={input} onPick={(o, el) => {
            const unit = el.form?.elements.namedItem("unit") as HTMLSelectElement | null;
            if (unit && o.unit && !initial.productId) unit.value = o.unit;
          }} />
        </label>
        <label className={label}>
          {t.quantity}
          <input name="quantity" type="number" min="0" step="any" required defaultValue={initial.quantity} className={input} />
        </label>
        <label className={label}>
          {t.unit}
          <select name="unit" defaultValue={initial.unit} className={input}>
            {UNITS.map((u) => <option key={u}>{u}</option>)}
          </select>
        </label>
        <label className={label}>
          {t.destination}
          <input name="destination" required defaultValue={initial.destination} placeholder={t.destinationPh} className={input} />
        </label>
        <label className={label}>
          {t.destCountry}
          <select name="destCountry" required defaultValue={initial.destCountry} className={input}>
            {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </label>
        <label className={label}>
          {t.currency}
          <select name="currency" defaultValue={initial.currency} className={input}>
            {currencies.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className={label}>
          {t.targetPrice}
          <input name="targetPrice" type="number" min="0" step="any" className={input} />
        </label>
        <label className={label}>
          {t.format}
          <select name="format" value={format} onChange={(e) => setFormat(e.target.value)} className={input} data-testid="lot-format">
            {Object.entries(formats).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className={label}>
          {t.direction}
          <select name="direction" defaultValue="BUY" className={input} data-testid="lot-direction">
            <option value="BUY">{t.directions.BUY}</option>
            <option value="SELL">{t.directions.SELL}</option>
          </select>
        </label>
        <label className={label}>
          {t.closesIn}
          <input name="closesInDays" type="number" min="1" max="90" defaultValue="10" className={input} />
        </label>
      </div>
      {format === "LONG_TERM" && (
        <div className="grid gap-4 rounded-md border border-blue-200 bg-blue-50/50 p-3 sm:grid-cols-3" data-testid="lt-schedule">
          <p className="text-xs text-slate-600 sm:col-span-3">{t.scheduleHint}</p>
          <label className={label}>{t.deliveries}<input name="deliveries" type="number" min="1" max="120" defaultValue="12" className={input} /></label>
          <label className={label}>{t.deliveryEvery}<input name="deliveryEvery" type="number" min="1" max="365" defaultValue="30" className={input} /></label>
          <label className={label}>{t.firstDelivery}<input name="firstDelivery" type="date" className={input} /></label>
        </div>
      )}
      <fieldset>
        <legend className={label}>{t.incoterms}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {INCOTERMS.map((i) => (
            <label key={i} className="flex items-center gap-1.5 rounded border border-slate-300 px-2 py-1 text-sm">
              <input type="checkbox" name="incoterms" value={i} /> {i}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">{t.incotermsHint}</p>
      </fieldset>
      <label className={label}>
        {t.description}
        <textarea name="description" rows={4} defaultValue={initial.description} placeholder={t.descriptionPh} className={input} />
      </label>
      <fieldset className="space-y-4 border border-line p-4" data-testid="lot-terms">
        <legend className="px-1 text-sm font-medium text-slate-700">{t.lotTerms}</legend>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="hot" /> <img src="/img/fire.png" alt="" className="h-4 w-4" /> {t.hot}</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="oneOff" /> {t.oneOff}</label>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={label}>
            {t.priceStep}
            <input name="priceStep" type="number" min="0" step="any" className={input} />
          </label>
          <label className={label}>
            {t.paymentMethod}
            <select name="paymentMethod" defaultValue="" className={input}>
              <option value="">{t.any}</option>
              {Object.entries(payments).filter(([k]) => (OFFERED_PAYMENTS as string[]).includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className={label}>
            {t.deliveryBy}
            <select name="deliveryBy" defaultValue="" className={input}>
              <option value="">{t.any}</option>
              {Object.entries(deliveryBy).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <label className={label}>
          {t.requirements}
          <textarea name="requirements" rows={3} className={input} />
        </label>
      </fieldset>
      <fieldset className="border border-line p-4" data-testid="lot-positions">
        <legend className="px-1 text-sm font-medium text-slate-700">{t.positions}</legend>
        <p className="mb-2 text-xs text-slate-500">{t.positionsHint}</p>
        {items.map((k) => (
          <div key={k} className="mb-2 grid grid-cols-2 items-end gap-2 sm:grid-cols-[2fr_1fr_1fr_3fr_auto]">
            <input name="iName" placeholder={t.posName} aria-label={t.posName} className={input} />
            <input name="iQty" type="number" min="0" step="any" placeholder={t.posQty} aria-label={t.posQty} className={input} />
            <select name="iUnit" aria-label={t.unit} className={input}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
            <input name="iDesc" placeholder={t.posDesc} aria-label={t.posDesc} className={input} />
            <button type="button" aria-label="✕" onClick={() => setItems(items.filter((x) => x !== k))} className="mb-1 px-2 py-1.5 text-slate-500 hover:bg-slate-100">✕</button>
          </div>
        ))}
        <button type="button" onClick={() => setItems([...items, next()])} className="text-sm font-medium text-brand" data-testid="add-position">+ {t.addPosition}</button>
      </fieldset>
      <fieldset className="border border-line p-4" data-testid="lot-docs-form">
        <legend className="px-1 text-sm font-medium text-slate-700">{t.docs}</legend>
        {docs.map((k) => (
          <div key={k} className="mb-2 grid items-end gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <input name="docTitle" placeholder={t.docTitle} aria-label={t.docTitle} className={input} />
            <input name="docUrl" type="url" placeholder="https://…" aria-label="URL" className={input} />
            <button type="button" aria-label="✕" onClick={() => setDocs(docs.filter((x) => x !== k))} className="mb-1 px-2 py-1.5 text-slate-500 hover:bg-slate-100">✕</button>
          </div>
        ))}
        <button type="button" onClick={() => setDocs([...docs, next()])} className="text-sm font-medium text-brand">+ {t.addDoc}</button>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="verifiedOnly" /> {t.verifiedOnly}
      </label>
      <button type="submit" disabled={pending} data-testid="publish-lot" className="bg-brand px-8 py-3 font-semibold text-white hover:bg-[#003eff] disabled:opacity-60">{t.publish}</button>
    </form>
  );
}

export function BidForm({
  lang, t, modes, rfqId, countries, currencies, initial, lot,
}: {
  lang: string;
  t: R;
  modes: Record<string, string>;
  rfqId: string;
  countries: Opt[];
  currencies: readonly string[];
  initial: {
    unitPrice: string; currency: string; incoterm: string; leadTimeDays: string; paymentTerms: string; originCountry: string; note: string;
    options: { mode: string; price: string; days: string; via: string }[];
    quantity: string; items: Record<string, { price: string; quantity: string }>;
  };
  // The lot: positions to price one by one, whole quantity, whether part of it may be offered, and if it is a selling lot.
  lot: { quantity: string; unit: string; items: { id: string; name: string; quantity: string; unit: string }[]; partial: boolean; selling: boolean };
}) {
  const [state, action, pending] = useActionState(submitBid, {});
  const [opts, setOpts] = useState(initial.options.length ? initial.options : [{ mode: "SEA", price: "", days: "", via: "" }]);
  return (
    <form onSubmit={keepValues(action)} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="rfqId" value={rfqId} />
      <ErrorBox t={t} state={state} />
      {state.saved && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{t.bidSaved}</p>}
      {lot.items.length > 0 && (
        <fieldset className="rounded-md border border-slate-200 p-4" data-testid="bid-items">
          <legend className="px-1 text-sm font-medium text-slate-700">{t.itemPrices}</legend>
          <p className="mb-2 text-xs text-slate-500">{lot.partial ? t.itemPricesHint : t.itemPricesFull}</p>
          {lot.items.map((it) => (
            <div key={it.id} className="mb-2 grid grid-cols-[2fr_1fr_1fr] items-end gap-2 text-sm">
              <input type="hidden" name="itemId" value={it.id} />
              <span>{it.name} <span className="text-xs text-slate-500">· {it.quantity} {it.unit}</span></span>
              <input name={`iPrice_${it.id}`} type="number" min="0" step="any" required={!lot.partial} defaultValue={initial.items[it.id]?.price ?? ""} placeholder={t.pricePerUnit.replace("{unit}", it.unit)} aria-label={`${it.name}: ${t.pricePerUnit.replace("{unit}", it.unit)}`} className={input} />
              <input name={`iQty_${it.id}`} type="number" min="0" max={it.quantity} step="any" readOnly={!lot.partial} defaultValue={initial.items[it.id]?.quantity ?? it.quantity} aria-label={`${it.name}: ${t.offerQty}`} className={input} />
            </div>
          ))}
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {lot.items.length === 0 && (
          <label className={label}>
            {t.unitPrice}
            <input name="unitPrice" type="number" min="0" step="any" required defaultValue={initial.unitPrice} className={input} />
          </label>
        )}
        {lot.items.length === 0 && lot.partial && (
          <label className={label}>
            {t.offerQty}, {lot.unit}
            <input name="quantity" type="number" min="0" max={lot.quantity} step="any" defaultValue={initial.quantity || lot.quantity} className={input} data-testid="bid-qty" />
            <span className="text-xs font-normal text-slate-500">{t.offerQtyHint.replace("{q}", `${lot.quantity} ${lot.unit}`)}</span>
          </label>
        )}
        <label className={label}>
          {t.currency}
          <select name="currency" defaultValue={initial.currency} className={input}>
            {currencies.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className={label}>
          Incoterm
          <select name="incoterm" defaultValue={initial.incoterm} className={input}>
            {INCOTERMS.map((i) => <option key={i}>{i}</option>)}
          </select>
        </label>
        <label className={label}>
          {t.leadTime}
          <input name="leadTimeDays" type="number" min="0" required defaultValue={initial.leadTimeDays} className={input} />
        </label>
        <label className={label}>
          {t.origin}
          <select name="originCountry" defaultValue={initial.originCountry} className={input}>
            {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </label>
        <label className={label}>
          {t.paymentTerms}
          <input name="paymentTerms" required defaultValue={initial.paymentTerms} placeholder={t.paymentTermsPh} className={input} />
        </label>
      </div>
      {!lot.selling && <fieldset className="rounded-md border border-slate-200 p-4">
        <legend className="px-1 text-sm font-medium text-slate-700">{t.delivery}</legend>
        <p className="mb-2 text-xs text-slate-500">{t.deliveryHint}</p>
        {opts.map((o, i) => (
          <div key={i} className="mb-2 grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_2fr_auto]">
            <select name="dMode" defaultValue={o.mode} aria-label={t.mode} className={input}>
              {MODES.map((m) => <option key={m} value={m}>{modes[m]}</option>)}
            </select>
            <input name="dPrice" type="number" min="0" step="any" defaultValue={o.price} placeholder={t.deliveryPrice} aria-label={t.deliveryPrice} className={input} />
            <input name="dDays" type="number" min="0" defaultValue={o.days} placeholder={t.days} aria-label={t.days} className={input} />
            <input name="dVia" defaultValue={o.via} placeholder={t.via} aria-label={t.via} className={input} />
            <button type="button" aria-label="✕" onClick={() => setOpts(opts.filter((_, j) => j !== i))} className="mb-1 rounded px-2 py-1.5 text-slate-500 hover:bg-slate-100">✕</button>
          </div>
        ))}
        <button type="button" onClick={() => setOpts([...opts, { mode: "RAIL", price: "", days: "", via: "" }])} className="text-sm font-medium text-blue-700">+ {t.addDelivery}</button>
      </fieldset>}
      <label className={label}>
        {t.note}
        <textarea name="note" rows={2} defaultValue={initial.note} className={input} />
      </label>
      <button disabled={pending} className="rounded-md bg-blue-700 px-5 py-2.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{t.submitBid}</button>
    </form>
  );
}
