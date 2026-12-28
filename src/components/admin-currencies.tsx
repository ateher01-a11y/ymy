import { refreshRates, saveSpreads } from "@/app/actions/rates";
import { db } from "@/lib/db";
import { TRANSFER_PCT } from "@/lib/fx";
import { isCrypto } from "@/lib/crypto-assets";
import { CRYPTO_MAX_AGE_MS } from "@/lib/crypto-rates";
import type { Dictionary, Locale } from "@/lib/i18n";

const card = "rounded-lg border border-slate-200 bg-white p-4";

/** Admin → Currencies: market rates per 1 USD with their source, and the conversion cost of each currency. */
export async function AdminCurrencies({ lang, dict, done, crypto }: { lang: Locale; dict: Dictionary; done?: string; crypto?: string }) {
  const s = dict.admin.currencies;
  // Fiat first, then coins; each group by code.
  const rows = (await db.currencyRate.findMany({ orderBy: { quote: "asc" } })).sort((a, b) => Number(isCrypto(a.quote)) - Number(isCrypto(b.quote)));
  const [, cryptoN, cryptoSrc] = crypto?.split(":") ?? [];
  const cryptoText = !crypto ? null : crypto.startsWith("ok") ? s.cryptoLoaded.replace("{n}", cryptoN ?? "0").replace("{src}", cryptoSrc ?? "") : s.cryptoFailed;
  const fmt = (d: Date) => new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" }).format(d);
  const doneText = !done ? null : done === "saved" ? s.saved : done.startsWith("ok") ? s.loaded.replace("{n}", done.slice(2)) : s.failed;
  return (
    <div className="space-y-6" data-testid="admin-currencies">
      {doneText && <p className={`rounded px-3 py-2 text-sm ${done === "fail" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`} data-testid="currencies-done">{doneText}</p>}
      {cryptoText && <p className={`rounded px-3 py-2 text-sm ${crypto === "fail" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`} data-testid="crypto-done">{cryptoText}</p>}
      <p className="text-sm text-slate-700">{s.intro.replace("{t}", String(TRANSFER_PCT))}</p>
      <p className="text-sm text-slate-700">{s.cryptoIntro.replace("{m}", String(CRYPTO_MAX_AGE_MS / 60_000))}</p>
      <form action={refreshRates}>
        <input type="hidden" name="lang" value={lang} />
        <button className="rounded bg-blue-700 px-4 py-2 text-sm text-white" data-testid="rates-refresh">{s.refresh}</button>
        <span className="ms-3 text-xs text-muted">{s.schedule}</span>
      </form>
      <form action={saveSpreads} className={card}>
        <input type="hidden" name="lang" value={lang} />
        <table className="text-sm">
          <thead><tr className="text-xs text-muted">{[s.colCode, s.colRate, s.colSource, s.colUpdated, s.colSpread].map((h) => <th key={h} className="px-2 text-start font-normal">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.quote} data-testid="currency-row">
                <td className="px-2 py-0.5 font-medium">{r.quote}</td>
                <td className="px-2 py-0.5 text-end">{new Intl.NumberFormat(lang, isCrypto(r.quote) && Number(r.perUsd) < 1 ? { maximumSignificantDigits: 6 } : { maximumFractionDigits: 4 }).format(Number(r.perUsd))}
                  {isCrypto(r.quote) && Number(r.perUsd) > 0 && <span className="ms-2 text-xs text-muted" data-testid="coin-usd">1 {r.quote} = {new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(1 / Number(r.perUsd))} USD</span>}</td>
                <td className="px-2 py-0.5 text-xs text-muted">{r.source ?? s.seed}</td>
                <td className="px-2 py-0.5 text-xs text-muted">{fmt(r.updatedAt)}</td>
                <td className="px-2 py-0.5"><input name={`spread.${r.quote}`} defaultValue={String(Number(r.spreadPct))} inputMode="decimal" className="w-20 rounded border border-slate-300 px-2 py-0.5 text-end" aria-label={`${r.quote} ${s.colSpread}`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="mt-3 rounded border border-blue-700 px-4 py-1.5 text-sm text-blue-700">{s.save}</button>
      </form>
    </div>
  );
}
