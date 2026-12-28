"use client";

import { useActionState } from "react";
import { createAgentKey } from "@/app/actions/agents";
import type { Dictionary } from "@/lib/i18n";

const input = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm";
type T = Dictionary["agents"];

export function AgentKeyForm({ lang, t }: { lang: string; t: T }) {
  const [state, action, pending] = useActionState(createAgentKey, {});
  return (
    <form action={action} className="space-y-3 text-sm" data-testid="agent-key-form">
      <input type="hidden" name="lang" value={lang} />
      {state.error && <p className="bg-red-50 px-3 py-2 text-red-700">{t.errors[state.error]}</p>}
      {state.key && (
        <div className="bg-emerald-50 p-3 text-emerald-800" data-testid="new-agent-key">
          {t.keyOnce}
          <input readOnly value={state.key} className={`${input} font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
      <label className="block">{t.keyName}<input name="name" required minLength={2} placeholder={t.keyNamePh} className={input} /></label>
      <fieldset>
        <legend className="mb-1">{t.level}</legend>
        <label className="flex items-start gap-2 py-0.5"><input type="radio" name="level" value="read" defaultChecked className="mt-1" /> {t.levelRead}</label>
        <label className="flex items-start gap-2 py-0.5"><input type="radio" name="level" value="order" className="mt-1" /> {t.levelOrder}</label>
      </fieldset>
      <label className="block">{t.maxOrder}<input name="maxOrderUsd" inputMode="decimal" placeholder="10000" className={input} /><span className="text-xs text-muted">{t.maxOrderHint}</span></label>
      <label className="block">{t.daily}<input name="dailyUsd" inputMode="decimal" placeholder="50000" className={input} /><span className="text-xs text-muted">{t.dailyHint}</span></label>
      <button disabled={pending} className="bg-brand px-4 py-2 text-white disabled:opacity-60">{t.create}</button>
    </form>
  );
}
