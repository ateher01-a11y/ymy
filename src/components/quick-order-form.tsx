"use client";

import { useActionState } from "react";
import { addQuick, previewQuick, type QuickOption } from "@/app/actions/quick";
import type { Dictionary } from "@/lib/i18n";

/** Quick order in two steps: paste or upload the list, see what every line means, then add it to the cart. */
export function QuickOrderForm({ lang, t, units }: { lang: string; t: Dictionary["bx"]["quick"]; units: Record<string, string> }) {
  const [state, action, pending] = useActionState(previewQuick, {});
  const n = (v: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 3 }).format(v);
  const u = (o: QuickOption) => units[o.unit] ?? o.unit;
  const label = (o: QuickOption) => `${o.name} · ${o.seller}`;
  return (
    <div className="space-y-6">
      <form action={action} className="space-y-3 text-sm" data-testid="quick-form">
        <input type="hidden" name="lang" value={lang} />
        <label className="block font-medium">{t.paste}
          <textarea name="lines" rows={10} placeholder={t.placeholder} className="mt-1 w-full rounded-md border border-slate-300 p-3 font-mono text-sm" />
        </label>
        <label className="block">{t.file}
          <input name="file" type="file" accept=".csv,.txt,.tsv,.xlsx" className="mt-1 block text-sm" />
        </label>
        <p className="text-xs text-slate-500">{t.format}</p>
        <button disabled={pending} className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60" data-testid="quick-submit">{t.preview}</button>
      </form>
      {state.empty && <p role="status" className="text-sm text-amber-800">{t.nothing}</p>}
      {state.rows && (
        <form action={addQuick} className="space-y-3 text-sm" data-testid="quick-result">
          <input type="hidden" name="lang" value={lang} />
          <h2 className="font-semibold">{t.checkTitle}</h2>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="text-start text-xs text-slate-500"><tr><th className="py-1 text-start">{t.line}</th><th className="text-start">{t.asked}</th><th className="text-start">{t.toCartQty}</th></tr></thead>
              <tbody>
                {state.rows.map((r) => {
                  const o = r.options[0];
                  const ok = r.status === "ok";
                  return (
                    <tr key={r.line} className="border-t border-slate-100 align-top" data-testid="quick-row" data-status={r.status}>
                      <td className="py-2 pe-3 text-slate-500">{r.line}</td>
                      <td className="py-2 pe-3"><span className="break-all font-mono">{r.ref}</span>{r.asked != null && <> × {n(r.asked)}</>}</td>
                      <td className="py-2">
                        {ok && (
                          <label className="flex items-start gap-2">
                            <input type="checkbox" name={`pick_${r.line}`} value={`${o.id}|${o.qty}`} defaultChecked className="mt-1" />
                            <span>{label(o)}<br /><b>{n(o.qty)} {u(o)}</b> × {o.price}</span>
                          </label>
                        )}
                        {r.status === "choose" && (
                          <select name={`pick_${r.line}`} defaultValue="" aria-label={t.pick} className="w-full max-w-md rounded border border-amber-400 bg-white px-2 py-1">
                            <option value="">{t.skip}</option>
                            {r.options.map((x) => <option key={x.id} value={`${x.id}|${x.qty}`}>{label(x)} · {n(x.qty)} {u(x)} × {x.price}</option>)}
                          </select>
                        )}
                        {!ok && <div className={r.status === "choose" || r.status === "duplicate" ? "text-amber-800" : "text-red-700"}>{t.st[r.status]}</div>}
                        {ok && o.raised && <div className="text-amber-800">{t.st.moq.replace("{n}", `${n(o.moq)} ${u(o)}`)}</div>}
                        {ok && o.inCart != null && <div className="text-amber-800">{t.inCart.replace("{n}", n(o.inCart))}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {state.rows.some((r) => r.options.length > 0) && <button className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white" data-testid="quick-add">{t.add}</button>}
        </form>
      )}
    </div>
  );
}
