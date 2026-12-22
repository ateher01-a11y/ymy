"use client";

import { useActionState, useState } from "react";
import { sendExportLead, type ExportLeadState } from "@/app/actions/export-market";
import type { Dictionary } from "@/lib/i18n";
import type { Question } from "@/lib/export-market";

type T = Dictionary["bx"]["export"];
type Answer = "yes" | "no" | "unsure";
const ANSWERS: Answer[] = ["yes", "no", "unsure"];
const input = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm";

/** Ten questions about the goods, the list of gaps they show, and the request with the answers attached. */
export function ExportReadiness({ t, form, lang, ids, dest, calc, countries, country }: {
  t: T; form: Dictionary["content"]["form"]; lang: string; ids: readonly Question[]; dest: string; calc: string; countries: [string, string][]; country: string;
}) {
  const [a, setA] = useState<Partial<Record<Question, Answer>>>({});
  const [state, action, pending] = useActionState<ExportLeadState, FormData>(sendExportLead, {});
  const answered = ids.filter((id) => a[id]);
  const gaps = answered.filter((id) => a[id] !== "yes");
  return (
    <form action={action} className="grid gap-8 lg:grid-cols-[3fr_2fr]" data-testid="exp-readiness">
      <ol className="divide-y divide-line border border-line">
        {ids.map((id, k) => (
          <li key={id} className="p-3">
            <fieldset className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <legend className="contents"><span className="min-w-0 flex-1 basis-64 text-sm">{k + 1}. {t.questions[id].ask}</span></legend>
              <span className="flex text-sm">
                {ANSWERS.map((v) => (
                  <label key={v} className={`-ms-px cursor-pointer border border-line px-3 py-1.5 focus-within:outline focus-within:outline-2 focus-within:outline-sky ${a[id] === v ? "bg-brand text-white" : "bg-white"}`}>
                    <input type="radio" name={`q_${id}`} value={v} checked={a[id] === v} onChange={() => setA({ ...a, [id]: v })} className="sr-only" />
                    {t[v]}
                  </label>
                ))}
              </span>
            </fieldset>
          </li>
        ))}
      </ol>
      <div className="space-y-5">
        <section aria-live="polite" data-testid="exp-gaps">
          <h3 className="text-lg text-navy">{t.gapsTitle}</h3>
          {answered.length === 0 && <p className="mt-1 text-sm text-muted">{t.gapsEmpty}</p>}
          {answered.length > 0 && (
            <p className="mt-1 text-sm">{t.gapsCount.replace("{done}", String(answered.length - gaps.length)).replace("{all}", String(ids.length))}{answered.length < ids.length ? ` ${t.gapsLeft.replace("{n}", String(ids.length - answered.length))}` : ""}</p>
          )}
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">{gaps.map((id) => <li key={id}>{t.questions[id].gap}</li>)}</ul>
        </section>
        <section id="request" className="space-y-3 border border-line p-4">
          <h3 className="text-lg text-navy">{t.requestTitle}</h3>
          {state.ok ? (
            <p className="bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status" data-testid="exp-sent">{t.sent}</p>
          ) : (
            <>
              <p className="text-sm text-muted">{t.requestText}</p>
              {state.error && <p className="bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{t.error}</p>}
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="dest" value={dest} />
              <input type="hidden" name="calc" value={calc} />
              <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
              <label className="block text-sm">{t.product}<input name="product" required minLength={2} maxLength={500} placeholder={t.productHint} className={input} /></label>
              <label className="block text-sm">{form.name}<input name="name" required minLength={2} maxLength={120} autoComplete="name" className={input} /></label>
              <label className="block text-sm">{form.email}<input name="email" type="email" required autoComplete="email" className={input} /></label>
              <label className="block text-sm">{form.phone}<input name="phone" type="tel" maxLength={40} autoComplete="tel" className={input} /></label>
              <label className="block text-sm">{form.company}<input name="company" maxLength={200} autoComplete="organization" className={input} /></label>
              <label className="block text-sm">{form.country}
                <select name="country" defaultValue={country} className={input}><option value="" />{countries.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
              </label>
              <button disabled={pending} className="bg-brand px-6 py-2.5 text-white disabled:opacity-60" data-testid="exp-send">{t.send}</button>
              <p className="text-xs text-muted">{form.privacy}</p>
            </>
          )}
        </section>
      </div>
    </form>
  );
}
