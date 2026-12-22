"use client";

import { useActionState, useState } from "react";
import { checkout, type CheckoutState } from "@/app/actions/cart";
import type { Dictionary } from "@/lib/i18n";

type Group = { key: string; supplier: string; supplierCountry: string; own: boolean; total: string; discount: string; payments: string[]; items: string[]; landed?: { delivery: string; other: string; total: string; partial: string } | null };
type C = Dictionary["cart"];

const field = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand";
const DELIVERY = ["SUPPLIER", "PICKUP", "CARRIER"] as const;

/** Checkout of the old site (cart2): per supplier, how to receive, when, and how to pay. */
export function CheckoutForm({ lang, c, groups, defaultAddress, buyer, note = "" }: { lang: string; c: C; groups: Group[]; defaultAddress: string; buyer: string; note?: string }) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(checkout, {});
  const [delivery, setDelivery] = useState<Record<string, string>>({});
  const needsAddress = groups.some((g) => (delivery[g.key] ?? "SUPPLIER") !== "PICKUP");

  return (
    <form action={action} className="space-y-8">
      <input type="hidden" name="lang" value={lang} />
      {state.error && <p className="border border-ymyred bg-red-50 px-4 py-3 text-sm text-ymyred" role="alert">{c.errors[state.error]}</p>}
      <p className="text-sm text-muted">{c.buyer}: <b className="text-slate-800">{buyer}</b></p>

      {groups.map((g, i) => (
        <section key={g.key} className="border border-line" data-testid="checkout-group">
          <header className="flex flex-wrap items-center justify-between gap-3 bg-tile-light px-5 py-3">
            <span className="font-bold text-navy">{c.order} {i + 1}: {g.supplier} <span className="font-normal text-muted">· {g.supplierCountry}</span></span>
            <span className="font-bold">{g.discount && <span className="me-3 text-sm font-normal text-emerald-700">{g.discount}</span>}{g.total}</span>
          </header>
          <ul className="list-disc space-y-1 px-10 py-3 text-sm text-slate-700">
            {g.items.map((it) => <li key={it}>{it}</li>)}
          </ul>
          {g.landed && (
            <div className="border-t border-line px-5 py-3 text-sm text-emerald-800" data-testid="checkout-delivery">
              <div>{g.landed.delivery}</div>
              {g.landed.partial && <div className="text-xs text-muted">{g.landed.partial}</div>}
              {g.landed.other && <div>{g.landed.other}</div>}
              <div className="font-bold">{g.landed.total}</div>
            </div>
          )}
          {g.own && <p className="px-5 pb-3 text-sm text-ymyred">{c.errors.own}</p>}
          <div className="grid gap-5 border-t border-line px-5 py-4 md:grid-cols-3">
            <fieldset>
              <legend className="text-sm font-medium">{c.delivery}</legend>
              {DELIVERY.map((d) => (
                <label key={d} className="mt-2 flex items-center gap-2 text-sm">
                  <input type="radio" name={`delivery_${g.key}`} value={d} defaultChecked={d === "SUPPLIER"} onChange={() => setDelivery((x) => ({ ...x, [g.key]: d }))} />
                  {c.deliveryMethods[d]}
                </label>
              ))}
            </fieldset>
            <div className="space-y-3">
              <label className="block text-sm font-medium">{c.date}<input type="date" name={`date_${g.key}`} className={field} /></label>
              <label className="block text-sm font-medium">{c.payment}
                <select name={`payment_${g.key}`} defaultValue={g.payments[0]} className={field}>
                  {g.payments.map((p) => <option key={p} value={p}>{c.paymentMethods[p as keyof C["paymentMethods"]]}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-sm font-medium">{c.comment}<textarea name={`comment_${g.key}`} rows={4} className={field} /></label>
          </div>
        </section>
      ))}

      {needsAddress && (
        <label className="block max-w-2xl text-sm font-medium">
          {c.address}
          <textarea name="address" required rows={2} defaultValue={defaultAddress} className={field} />
          <span className="mt-1 block text-xs font-normal text-muted">{c.addressHint}</span>
          {note && <span className="mt-1 block text-xs font-normal text-muted" data-testid="checkout-estimate-note">{note}</span>}
        </label>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={pending} className="bg-brand px-10 py-3 text-lg text-white hover:bg-[#003eff] disabled:opacity-60">{c.confirm}</button>
        <span className="text-sm text-muted">{c.confirmHint}</span>
      </div>
    </form>
  );
}
