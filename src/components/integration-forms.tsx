"use client";

import { useActionState } from "react";
import { addWebhook, createApiKey, importFeed } from "@/app/actions/integrations";
import type { Dictionary } from "@/lib/i18n";
import { type CategoryOption, CategoryPicker } from "@/components/category-picker";

const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
const button = "rounded-md bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60";
type T = Dictionary["integrations"];

export function ApiKeyForm({ lang, t }: { lang: string; t: T }) {
  const [state, action, pending] = useActionState(createApiKey, {});
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="lang" value={lang} />
      {state.error && <p className="rounded bg-red-50 px-3 py-2 text-red-700">{t.errors[state.error]}</p>}
      {state.key && (
        <div className="rounded bg-emerald-50 p-3 text-emerald-800" data-testid="new-key">
          {t.keyOnce}
          <input readOnly value={state.key} className={`${input} font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
      <label className="block">{t.keyName}<input name="name" required minLength={2} placeholder="1C, ERP, WMS…" className={input} /></label>
      <label className="flex items-center gap-2"><input type="checkbox" name="write" defaultChecked /> {t.scopeWrite}</label>
      <p className="text-xs text-slate-500">{t.scopeHint}</p>
      <button disabled={pending} className={button}>{t.createKey}</button>
    </form>
  );
}

export function WebhookForm({ lang, t, events }: { lang: string; t: T; events: readonly string[] }) {
  const [state, action, pending] = useActionState(addWebhook, {});
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="lang" value={lang} />
      {state.error && <p className="rounded bg-red-50 px-3 py-2 text-red-700">{t.errors[state.error]}</p>}
      {state.saved && <p className="rounded bg-emerald-50 px-3 py-2 text-emerald-800">{t.hookSaved}</p>}
      <label className="block">{t.hookUrl}<input name="url" type="url" required placeholder="https://erp.example.com/ymy/webhook" className={input} /></label>
      <fieldset>
        <legend className="mb-1">{t.hookEvents}</legend>
        {events.map((e) => (
          <label key={e} className="flex items-start gap-2 py-0.5">
            <input type="checkbox" name="events" value={e} defaultChecked className="mt-1" />
            <span><code className="text-xs">{e}</code> — {t.events[e as keyof T["events"]]}</span>
          </label>
        ))}
      </fieldset>
      <button disabled={pending} className={button}>{t.addHook}</button>
    </form>
  );
}

const UNITS = ["pcs", "t", "kg", "m", "m2", "m3", "l", "set", "pallet", "TEU"];

export function ImportForm({ lang, t, categories = [], picker = { ph: "", none: "" }, countries = [], defaultOrigin = "", unitLabels = {} }: {
  lang: string; t: T;
  unitLabels?: Record<string, string>;
  categories?: CategoryOption[];
  picker?: { ph: string; none: string };
  countries?: { code: string; name: string }[];
  defaultOrigin?: string;
}) {
  const [state, action, pending] = useActionState(importFeed, {});
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="lang" value={lang} />
      {state.error && <p className="rounded bg-red-50 px-3 py-2 text-red-700">{t.errors[state.error]}{state.message ? `: ${state.message}` : ""}</p>}
      {state.result && (
        <p className={`rounded px-3 py-2 ${state.result.errors ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`} data-testid="import-result">
          {t.importDone}: {t.rows} {state.result.total} · {t.updated} {state.result.updated} · {t.created} {state.result.created} · {t.rowErrors} {state.result.errors}
          {state.result.errors > 0 && <span className="block text-xs">{t.errorsInLog}</span>}
        </p>
      )}
      <label className="block">{t.feedUrl}<input name="url" type="url" placeholder="https://example.com/price.yml" className={input} /></label>
      <label className="block">{t.feedFile}<input name="file" type="file" accept=".csv,.txt,.xml,.yml" className={input} /></label>
      {categories.length > 0 && (
        <fieldset className="grid gap-3 rounded border border-slate-200 p-3 sm:grid-cols-3">
          <legend className="px-1 text-xs text-slate-500">{t.newItemsDefaults}</legend>
          <label className="block">{t.defaultCategory}
            <CategoryPicker name="defaultCategoryId" options={categories} placeholder={picker.ph} empty={picker.none} className={input} />
          </label>
          <label className="block">{t.defaultOrigin}
            <select name="defaultOrigin" defaultValue={defaultOrigin} className={input}>
              <option value="">—</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <label className="block">{t.defaultUnit}
            <select name="defaultUnit" defaultValue="pcs" className={input}>
              {UNITS.map((u) => <option key={u} value={u}>{unitLabels[u] ?? u}</option>)}
            </select>
          </label>
        </fieldset>
      )}
      <p className="text-xs text-slate-500">{t.feedHint}</p>
      <p className="text-xs"><a href="/templates/ymy-price-template.csv" download className="text-blue-700 underline" data-testid="feed-template">{t.feedTemplate}</a></p>
      <button disabled={pending} className={button}>{t.importNow}</button>
    </form>
  );
}
