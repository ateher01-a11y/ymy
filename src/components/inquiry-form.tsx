"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { sendInquiry } from "@/app/actions/content";
import type { Dictionary } from "@/lib/i18n";

const field = "mt-1 w-full border border-blue-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand";

/** Site forms of the old ymy.ru: "Оставить заявку", feedback, question to the Q&A page. */
export function InquiryForm({
  kind, lang, t, countries, defaultCountry, plans,
}: {
  kind: "SUPPLIER" | "CONTACT" | "QUESTION";
  lang: string;
  t: Dictionary["content"]["form"];
  countries?: { code: string; name: string }[];
  defaultCountry?: string;
  /** Tariff names by id: the form opened from the pricing page (?plan=) starts with the chosen one. */
  plans?: Record<string, string>;
}) {
  const plan = useSearchParams().get("plan") ?? "";
  const [state, action, pending] = useActionState(sendInquiry, {});
  if (state.ok) return <p className="border border-emerald-300 bg-emerald-50 px-5 py-4 text-emerald-800" role="status" data-testid="inquiry-sent">{t.sent[kind]}</p>;
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" data-testid={`inquiry-${kind.toLowerCase()}`}>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="kind" value={kind} />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {state.error && <p role="alert" className="bg-red-50 px-3 py-2 text-sm text-ymyred sm:col-span-2">{t.error}</p>}
      <label className="text-sm font-medium">{t.name}<input name="name" required minLength={2} className={field} /></label>
      {kind === "SUPPLIER" && <label className="text-sm font-medium">{t.company}<input name="company" required className={field} /></label>}
      <label className="text-sm font-medium">{t.email}<input name="email" type="email" required className={field} /></label>
      {kind !== "QUESTION" && <label className="text-sm font-medium">{t.phone}<input name="phone" type="tel" className={field} /></label>}
      {kind === "SUPPLIER" && countries && (
        <label className="text-sm font-medium">{t.country}
          <select name="country" defaultValue={defaultCountry} className={field}>
            {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </label>
      )}
      <label className="text-sm font-medium sm:col-span-2">{kind === "SUPPLIER" ? t.aboutGoods : kind === "QUESTION" ? t.question : t.message}
        <textarea name="message" rows={4} required={kind !== "SUPPLIER"} defaultValue={plans?.[plan] ? `${plans[plan]}\n` : undefined} className={field} />
      </label>
      <div className="sm:col-span-2">
        <button disabled={pending} className="bg-brand px-10 py-3 text-white hover:bg-[#003eff] disabled:opacity-60">{t.submit[kind]}</button>
        <p className="mt-2 text-xs text-muted">{t.privacy}</p>
      </div>
    </form>
  );
}
