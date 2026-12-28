"use client";

import { useActionState } from "react";
import { askForItem, type AskState } from "@/app/actions/producer-items";
import type { Dictionary } from "@/lib/i18n";

const field = "mt-1 w-full border border-blue-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand";

/** Request for photos and a quotation from a company that has not joined the platform yet. */
export function ItemAskForm({ lang, slug, x, f, errorText }: { lang: string; slug: string; x: Dictionary["producerItems"]; f: Dictionary["content"]["form"]; errorText: string }) {
  const [state, action, pending] = useActionState<AskState, FormData>(askForItem, {});
  if (state.ok) return <p role="status" className="border border-emerald-300 bg-emerald-50 px-5 py-4 text-emerald-800" data-testid="item-asked">{x.sent.replace("{email}", state.email ?? "")}</p>;
  const v = state.fields ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" data-testid="item-ask">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="slug" value={slug} />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {state.error && <p role="alert" className="bg-red-50 px-3 py-2 text-sm text-ymyred sm:col-span-2">{state.error === "limit" ? x.limit : errorText}</p>}
      <div className="flex flex-wrap gap-5 text-sm sm:col-span-2">
        <label className="flex items-center gap-2"><input type="checkbox" name="wants" value="PHOTO" defaultChecked className="h-4 w-4 accent-[#364F9D]" /> {x.wantPhoto}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="wants" value="QUOTE" defaultChecked className="h-4 w-4 accent-[#364F9D]" /> {x.wantQuote}</label>
      </div>
      <label className="text-sm font-medium">{x.quantity}<input name="quantity" maxLength={100} defaultValue={v.quantity} className={field} /></label>
      <label className="text-sm font-medium">{x.city}<input name="city" maxLength={120} defaultValue={v.city} className={field} /></label>
      <label className="text-sm font-medium">{f.name}<input name="name" required minLength={2} maxLength={120} autoComplete="name" defaultValue={v.name} className={field} /></label>
      <label className="text-sm font-medium">{f.company}<input name="company" maxLength={200} autoComplete="organization" defaultValue={v.company} className={field} /></label>
      <label className="text-sm font-medium">{f.email}<input name="email" type="email" required maxLength={200} autoComplete="email" defaultValue={v.email} className={field} /></label>
      <label className="text-sm font-medium">{f.phone}<input name="phone" type="tel" maxLength={40} autoComplete="tel" defaultValue={v.phone} className={field} /></label>
      <label className="text-sm font-medium sm:col-span-2">{f.message}<textarea name="message" rows={3} maxLength={2000} defaultValue={v.message} className={field} /></label>
      <div className="sm:col-span-2">
        <button disabled={pending} className="bg-brand px-8 py-3 text-white hover:bg-[#003eff] disabled:opacity-60" data-testid="item-ask-send">{x.send}</button>
        <p className="mt-2 text-xs text-muted">{f.privacy}</p>
      </div>
    </form>
  );
}
