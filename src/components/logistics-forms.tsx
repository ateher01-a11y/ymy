"use client";

import { useActionState, useState } from "react";
import { createOffer, requestSpace } from "@/app/actions/logistics";
import { keepValues } from "@/components/use-keep-form";
import type { Dictionary } from "@/lib/i18n";

type L = Dictionary["logisticsForm"];
type O = Dictionary["offerPage"];
const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none";
const label = "block text-sm font-medium text-slate-700";
const UNITS = ["TEU", "FEU", "t", "m3", "pallet", "kg", "wagon", "truck"];

function ErrorBox({ errors, state }: { errors: L["errors"]; state: { error?: keyof L["errors"]; issues?: string[] } }) {
  if (!state.error) return null;
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {errors[state.error]}
      {state.issues && state.issues.length > 0 && <span className="block text-xs">({state.issues.join(", ")})</span>}
    </p>
  );
}

export function OfferForm({
  lang, t, modes, countries, currencies, defaults,
}: {
  lang: string;
  t: L;
  modes: Record<string, string>;
  countries: { code: string; name: string }[];
  currencies: readonly string[];
  defaults: { originCountry: string; currency: string };
}) {
  const [state, action, pending] = useActionState(createOffer, {});
  const [auction, setAuction] = useState(false);
  const country = (name: string, def: string) => (
    <select name={name} defaultValue={def} className={input}>
      {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
    </select>
  );
  return (
    <form onSubmit={keepValues(action)} className="space-y-5 rounded-lg border border-slate-200 bg-white p-6">
      <input type="hidden" name="lang" value={lang} />
      <ErrorBox errors={t.errors} state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={label}>
          {t.mode}
          <select name="mode" defaultValue="SEA" className={input}>
            {Object.entries(modes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className={label}>{t.origin}<input name="origin" required className={input} /></label>
        <label className={label}>{t.originCountry}{country("originCountry", defaults.originCountry)}</label>
        <label className={label}>{t.via}<input name="via" className={input} /></label>
        <label className={label}>{t.destination}<input name="destination" required className={input} /></label>
        <label className={label}>{t.destCountry}{country("destCountry", defaults.originCountry)}</label>
        <label className={label}>{t.departsAt}<input name="departsAt" type="date" className={input} /></label>
        <label className={label}>{t.transitDays}<input name="transitDays" type="number" min="0" required className={input} /></label>
        <span />
        <label className={label}>{t.capacity}<input name="capacity" type="number" min="0" step="any" required className={input} /></label>
        <label className={label}>
          {t.capacityUnit}
          <select name="capacityUnit" defaultValue="TEU" className={input}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
        </label>
        <span />
        <label className={label}>{t.price}<input name="price" type="number" min="0" step="any" required className={input} /></label>
        <label className={label}>
          {t.currency}
          <select name="currency" defaultValue={defaults.currency} className={input}>{currencies.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="hot" /> 🔥 {t.hot}</label>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="auction" checked={auction} onChange={(e) => setAuction(e.target.checked)} /> {t.auction}</label>
        {auction && <label className="flex items-center gap-2 text-sm">{t.auctionDays}<input name="auctionDays" type="number" min="1" max="30" defaultValue="3" className="w-20 rounded-md border border-slate-300 px-2 py-1" /></label>}
      </div>
      <button disabled={pending} className="rounded-md bg-blue-700 px-5 py-2.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{t.submit}</button>
    </form>
  );
}

export function BookingForm({
  lang, t, errors, offerId, unit, auction, reserve, deals,
}: {
  lang: string;
  t: O;
  errors: L["errors"];
  offerId: string;
  unit: string;
  auction: boolean;
  reserve: string;
  deals: { id: string; title: string }[];
}) {
  const [state, action, pending] = useActionState(requestSpace, {});
  return (
    <form onSubmit={keepValues(action)} className="space-y-3">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="offerId" value={offerId} />
      <ErrorBox errors={errors} state={state} />
      {state.saved && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{t.sent}</p>}
      <label className={label}>{t.quantity}, {unit}<input name="quantity" type="number" min="0" step="any" required className={input} /></label>
      {auction && <label className={label}>{t.yourPrice}<input name="price" type="number" min={reserve} step="any" required defaultValue={reserve} className={input} /></label>}
      <label className={label}>{t.cargo}<input name="cargo" required placeholder={t.cargoPh} className={input} /></label>
      {deals.length > 0 && (
        <label className={label}>
          {t.linkDeal}
          <select name="dealId" className={input}>
            <option value="">{t.noDeal}</option>
            {deals.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        </label>
      )}
      <button disabled={pending} className="w-full rounded-md bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{t.send}</button>
    </form>
  );
}
