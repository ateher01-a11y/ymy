import { saveFinanceSettings, saveTradeCosts } from "@/app/actions/settings";
import { mergeCostParams } from "@/lib/landed-cost";
import { db } from "@/lib/db";
import { commissionRate, getSetting } from "@/lib/settings";
import { mergeServices } from "@/lib/trade-costs";
import { formatMoney } from "@/lib/money";
import type { Dictionary, Locale } from "@/lib/i18n";
import Link from "next/link";

/** Admin → Finance: commission rate, commission earned by currency, bank tariffs used in price estimates. */
export async function AdminFinance({ lang, dict, done }: { lang: Locale; dict: Dictionary; done?: string }) {
  const f = dict.adminFinance;
  const [rate, bankJson, costJson, closed] = await Promise.all([
    commissionRate(),
    getSetting("bankServices"),
    getSetting("tradeCosts"),
    db.deal.findMany({ where: { status: "CLOSED", commission: { not: null } }, include: { seller: true }, orderBy: { updatedAt: "desc" }, take: 200 }),
  ]);
  const services = mergeServices(bankJson);
  const cp = mergeCostParams(costJson);
  const numeric = Object.entries(cp).filter(([, v]) => typeof v === "number") as [string, number][];
  const byCur = new Map<string, { n: number; accepted: number; commission: number; refunded: number }>();
  for (const d of closed) {
    const x = byCur.get(d.currency) ?? { n: 0, accepted: 0, commission: 0, refunded: 0 };
    x.n += 1;
    x.accepted += Number(d.acceptedTotal ?? 0);
    x.commission += Number(d.commission ?? 0);
    x.refunded += Number(d.refunded ?? 0);
    byCur.set(d.currency, x);
  }
  const cell = "border-t border-slate-100 py-1.5";
  const inp = "w-20 rounded border border-slate-300 px-1 py-0.5 text-end";
  return (
    <div className="space-y-6" data-testid="admin-finance">
      {done && <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{f.saved}</p>}
      <form action={saveFinanceSettings} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 text-sm">
        <input type="hidden" name="lang" value={lang} />
        <label className="flex items-center gap-3 font-medium">
          {f.rate}
          <input name="commissionRate" type="number" min="0" max="50" step="0.01" defaultValue={rate} className={inp} data-testid="commission-rate" /> %
        </label>
        <p className="text-xs text-slate-500">{f.rateHint}</p>
        <h3 className="pt-2 font-semibold">{f.bank}</h3>
        <p className="text-xs text-slate-500">{f.bankHint}</p>
        <table className="w-full">
          <thead className="text-xs text-slate-500"><tr><th className="text-start">{f.service}</th><th>%</th><th>min USD</th><th>max USD</th><th>+ USD</th></tr></thead>
          <tbody>
            {Object.values(services).map((s) => (
              <tr key={s.id}>
                <td className={cell}>{dict.dealX.bank[s.id as keyof typeof dict.dealX.bank] ?? s.id}{s.perQuarter ? ` · ${f.perQuarter}` : s.perYear ? ` · ${f.perYear}` : ""}</td>
                <td className={`${cell} text-end`}><input name={`${s.id}_pct`} type="number" step="any" min="0" defaultValue={s.pct} className={inp} /></td>
                <td className={`${cell} text-end`}><input name={`${s.id}_minUsd`} type="number" step="any" min="0" defaultValue={s.minUsd ?? ""} className={inp} /></td>
                <td className={`${cell} text-end`}><input name={`${s.id}_maxUsd`} type="number" step="any" min="0" defaultValue={s.maxUsd ?? ""} className={inp} /></td>
                <td className={`${cell} text-end`}><input name={`${s.id}_flatUsd`} type="number" step="any" min="0" defaultValue={s.flatUsd ?? ""} className={inp} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white">{f.save}</button>
      </form>

      <form action={saveTradeCosts} className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm" data-testid="trade-costs-form">
        <input type="hidden" name="lang" value={lang} />
        <h3 className="font-semibold">{f.costsTitle}</h3>
        <p className="text-xs text-slate-500">{f.costsHint}</p>
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {numeric.map(([k, v]) => (
            <label key={k} className="flex items-center justify-between gap-2 border-t border-slate-100 py-1">
              <span>{f.params[k as keyof typeof f.params] ?? k}</span>
              <input name={`tc_${k}`} type="number" step="any" min="0" defaultValue={v} className={inp} />
            </label>
          ))}
        </div>
        <div>
          <div className="font-medium">{f.moneyTitle}</div>
          <div className="mt-1 flex flex-wrap gap-3">
            {Object.entries(cp.moneyPct).map(([cur, v]) => (
              <label key={cur} className="flex items-center gap-1">{cur}<input name={`money_${cur}`} type="number" step="any" min="0" defaultValue={v} className={inp} />%</label>
            ))}
          </div>
        </div>
        <button className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white">{f.save}</button>
      </form>

      <section className="rounded-lg border border-slate-200 bg-white p-5 text-sm">
        <h3 className="mb-2 font-semibold">{f.earned}</h3>
        {byCur.size === 0 ? <p className="text-slate-500">{f.none}</p> : (
          <table className="w-full" data-testid="commission-report">
            <thead className="text-xs text-slate-500"><tr><th className="text-start">{f.currency}</th><th className="text-end">{f.deals}</th><th className="text-end">{f.accepted}</th><th className="text-end">{f.commission}</th><th className="text-end">{f.refunded}</th></tr></thead>
            <tbody>
              {[...byCur.entries()].map(([cur, x]) => (
                <tr key={cur}>
                  <td className={cell}>{cur}</td>
                  <td className={`${cell} text-end`}>{x.n}</td>
                  <td className={`${cell} text-end`}>{formatMoney(x.accepted, cur, lang)}</td>
                  <td className={`${cell} text-end font-semibold`}>{formatMoney(x.commission, cur, lang)}</td>
                  <td className={`${cell} text-end`}>{formatMoney(x.refunded, cur, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <ul className="mt-3 space-y-1 text-xs">
          {closed.slice(0, 30).map((d) => (
            <li key={d.id}><Link href={`/${lang}/deals/${d.id}`} className="text-blue-700 hover:underline">{d.id.slice(-6).toUpperCase()}</Link> · {d.seller.name} · {formatMoney(d.acceptedTotal ?? 0, d.currency, lang)} · {f.commission}: {formatMoney(d.commission ?? 0, d.currency, lang)} ({String(d.commissionRate ?? "")}%)</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
