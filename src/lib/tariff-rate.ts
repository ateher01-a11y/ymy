import { convert, type Rates } from "@/lib/money";

/** A duty rate: percent of the value, an amount per kg or per piece, or both. */
export type Specific = { amount: number; currency: string; per: "kg" | "piece"; of: number };
export type Rate = {
  pct: number;
  sp?: Specific;
  /** add: percent plus the amount; min: percent but not less than the amount. */
  mode?: "add" | "min";
  capPct?: number; // "MAX 18 %": the whole duty is not above this share of the value
  unread?: boolean; // the expression has a part we can't count (per hectolitre, per % of alcohol, entry price)
};

const n = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
const CUR: Record<string, string> = { "€": "EUR", евро: "EUR", eur: "EUR", "£": "GBP", gbp: "GBP", $: "USD", usd: "USD", "¢": "USD", долл: "USD", yen: "JPY", rub: "RUB", руб: "RUB" };

/**
 * Reads a rate as the tariffs write it: "12.10 %", "96.50 EUR / 1000 kg", "8.00 % + 42.00 EUR / 100 kg MAX 18.00 %",
 * "Free", "2.5%", "0.4¢/kg + 20%", "10 % но не менее 0,5 EUR/кг". Null: no duty rate in the text. dollar: whose dollars and cents
 * the tariff means.
 */
export function parseRate(text: string | null | undefined, dollar = "USD"): Rate | null {
  const t = (text ?? "").replace(/<[^>]+>/g, "").replace(/\u00a0/g, " ").trim();
  if (!t) return null;
  if (/^(free|nihil|nil|0|беспошлинно)$/i.test(t)) return { pct: 0 };
  let rest = t;
  const out: Rate = { pct: 0 };
  const cap = /MAX\s*([\d.,]+)\s*%/i.exec(rest);
  if (cap) { out.capPct = n(cap[1]); rest = rest.replace(cap[0], " "); }
  const min = /(MIN|но не менее|not less than)/i.test(rest);
  const pct = /(\d[\d.,]*)\s*%/.exec(rest);
  if (pct) { out.pct = n(pct[1]); rest = rest.replace(pct[0], " "); }
  const sp = /(?:([$€£])\s*)?(\d[\d.,]*)\s*(EUR|GBP|USD|RUB|yen|€|£|¢|\$|евро|руб\.?|долл\.?)?\s*(?:\/|за|per)\s*([\d ]*)\s*(1000 ?kg|kg|кг|т\b|tonne|t\b|number|item|p\/st|no\.|each|шт|pcs?)/i.exec(rest);
  if (sp) {
    const mark = (sp[3] ?? sp[1] ?? "").toLowerCase().replace(".", "");
    const currency = /[$¢]/.test(mark) ? dollar : CUR[mark];
    const u = sp[5].toLowerCase();
    const per = /kg|кг|^т|tonne|^t/.test(u) ? "kg" : "piece";
    const of = (sp[4].trim() ? n(sp[4]) : 1) * (/^т|tonne|^t/.test(u) || u.startsWith("1000") ? 1000 : 1);
    if (currency) {
      out.sp = { amount: n(sp[2]) / (mark === "¢" ? 100 : 1), currency, per, of };
      out.mode = min ? "min" : "add";
    } else out.unread = true;
    rest = rest.replace(sp[0], " ");
  }
  if (/\d/.test(rest)) out.unread = true;
  if (!pct && !out.sp) return out.unread ? { pct: 0, unread: true } : null;
  return out;
}

export type RateBase = { value: number; currency: string; rates: Rates; tons?: number | null; pieces?: number | null };

/** Duty amount of a rate on a customs value. exact: false when a specific part could not be counted. */
export function rateAmount(r: Rate, b: RateBase): { amount: number; exact: boolean } {
  let amount = (b.value * r.pct) / 100;
  let exact = !r.unread;
  if (r.sp) {
    const units = r.sp.per === "kg" ? (b.tons ? b.tons * 1000 : null) : b.pieces ?? null;
    const known = r.sp.currency === b.currency || (b.rates[r.sp.currency] && b.rates[b.currency]);
    if (units == null || !known) exact = false;
    else {
      const s = convert((r.sp.amount * units) / r.sp.of, r.sp.currency, b.currency, b.rates);
      amount = r.mode === "min" ? Math.max(amount, s) : amount + s;
    }
  }
  if (r.capPct != null) amount = Math.min(amount, (b.value * r.capPct) / 100);
  return { amount, exact };
}

/** "12.1 % + 63 EUR / 1000 kg" for labels. */
export function rateText(r: Rate) {
  const f = (v: number) => String(Math.round(v * 1000) / 1000);
  const sp = r.sp ? `${f(r.sp.amount)} ${r.sp.currency}/${r.sp.of === 1000 && r.sp.per === "kg" ? "t" : `${r.sp.of > 1 ? r.sp.of + " " : ""}${r.sp.per === "kg" ? "kg" : "pc"}`}` : "";
  if (!sp) return `${f(r.pct)}%`;
  if (!r.pct) return sp;
  return r.mode === "min" ? `${f(r.pct)}% (min ${sp})` : `${f(r.pct)}% + ${sp}`;
}
