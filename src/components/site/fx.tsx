import { getFx } from "@/lib/fx-server";
import { FIAT_CURRENCIES, inDisplay, pairCostPct, pairRate } from "@/lib/fx";
import { CRYPTO } from "@/lib/crypto-assets";
import { formatMoney } from "@/lib/money";
import { setCurrency } from "@/app/actions/currency";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import type { Dictionary, Locale } from "@/lib/i18n";

/** Header: the currency the buyer pays in; all "≈" prices and sorting use it. */
export async function CurrencyPicker({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const fx = await getFx(lang);
  return (
    <form action={setCurrency} className="flex items-center gap-1.5 py-1.5 text-[12px]" data-testid="currency-picker">
      <input type="hidden" name="lang" value={lang} />
      <label htmlFor="cur">{dict.fx.currency}:</label>
      <AutoSubmitSelect key={fx.display} id="cur" name="cur" defaultValue={fx.display} className="cursor-pointer border-0 border-b border-dashed border-white bg-transparent py-0.5 text-[12px] text-white outline-none [&>*]:text-slate-800">
        <optgroup label={dict.fx.fiat}>{FIAT_CURRENCIES.filter((c) => fx.rates[c]).map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
        {CRYPTO.some((c) => fx.rates[c]) && <optgroup label={dict.fx.crypto}>{CRYPTO.filter((c) => fx.rates[c]).map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>}
      </AutoSubmitSelect>
      <noscript><button className="underline">OK</button></noscript>
    </form>
  );
}

/** "≈ 45 600 ₽" — a seller's amount in the buyer's currency, conversion and transfer included; nothing when the currencies match. */
export async function InDisplay({ amount, currency, lang, dict, className = "" }: { amount: number; currency: string; lang: Locale; dict: Dictionary; className?: string }) {
  const fx = await getFx(lang);
  if (currency === fx.display || !fx.rates[currency] || !Number.isFinite(amount)) return null;
  const v = inDisplay(amount, currency, fx);
  return (
    <span className={`text-muted ${className}`} title={dict.fx.hint.replace("{p}", fmtPct(v.costPct, lang))} data-testid="in-display">
      ≈ {formatMoney(v.value, fx.display, lang)}
    </span>
  );
}

/** Buy box line: market rate of the pair, the conversion and transfer cost, and the effective rate. */
export async function PairRate({ currency, lang, dict }: { currency: string; lang: Locale; dict: Dictionary }) {
  const fx = await getFx(lang);
  if (currency === fx.display || !fx.rates[currency] || !fx.rates[fx.display]) return null;
  const market = pairRate(currency, fx.display, fx.rates);
  const cost = pairCostPct(currency, fx.display, fx);
  const n = (v: number) => new Intl.NumberFormat(lang, v < 1 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 2 }).format(v);
  return (
    <p className="mt-2 text-xs text-muted" data-testid="pair-rate">
      {dict.fx.rateLine.replace("{from}", currency).replace("{to}", fx.display).replace("{market}", n(market)).replace("{cost}", fmtPct(cost, lang)).replace("{eff}", n(market * (1 + cost / 100))).replaceAll("{to}", fx.display)}
    </p>
  );
}

const fmtPct = (v: number, lang: string) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(v);
