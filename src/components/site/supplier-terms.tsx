import { SAFE_DEAL_LIVE } from "@/config/payments";
import type { Company } from "@prisma/client";
import type { Dictionary, Locale } from "@/lib/i18n";
import { countryName, formatMoney } from "@/lib/money";
import { acceptedPayments, parseDiscounts } from "@/lib/pricing";
import { weekdayNames } from "@/lib/weekdays";
import { flag } from "@/components/site/blocks";

/** Badges the old site showed next to a supplier, derived from its data. */
export function supplierBadges(c: Company, dict: Dictionary) {
  const b = dict.supplier.badges;
  const out: string[] = [];
  if (c.verified) out.push(b.verified);
  if (SAFE_DEAL_LIVE && c.paymentMethods.includes("SAFE_DEAL")) out.push(b.safeDeal);
  if (c.paymentMethods.includes("DEFERRED")) out.push(b.deferred);
  if (c.freeDeliveryFrom != null) out.push(b.freeDelivery);
  if (parseDiscounts(c.discounts).length) out.push(b.discounts);
  if (c.dealsDone >= 1) out.push(b.deals.replace("{n}", String(c.dealsDone)));
  return out;
}

const h3 = "mb-3 text-[18px] font-medium text-navy";

/** The supplier's conditions of work: order, schedule, payment, regions, returns. */
export function SupplierTerms({ c, lang, dict, compact = false }: { c: Company; lang: Locale; dict: Dictionary; compact?: boolean }) {
  const s = dict.supplier;
  const cur = c.termsCurrency ?? "USD";
  const discounts = parseDiscounts(c.discounts);
  const wd = weekdayNames(lang);
  const hasSchedule = c.orderDays.length > 0 || c.deliveryDays.length > 0;
  const payments = c.paymentMethods.length ? acceptedPayments(c.paymentMethods) : [];
  const row = "flex justify-between gap-3 border-b border-line py-1.5 last:border-0";
  return (
    <div className="space-y-6 text-sm" data-testid="supplier-terms">
      <div>
        <h3 className={h3}>{s.conditions}</h3>
        <dl>
          <div className={row}><dt className="text-muted">{s.minOrder}</dt><dd>{c.minOrder != null ? formatMoney(c.minOrder, cur, lang) : s.none}</dd></div>
          <div className={row}><dt className="text-muted">{s.deliveryCost}</dt><dd className="text-end">{c.deliveryCost ?? s.byAgreement}</dd></div>
          {c.freeDeliveryFrom != null && <div className={row}><dt className="text-muted">{s.freeDeliveryFrom}</dt><dd>{formatMoney(c.freeDeliveryFrom, cur, lang)}</dd></div>}
        </dl>
        {discounts.length > 0 && (
          <table className="mt-3 w-full" data-testid="discount-table">
            <caption className="mb-1 text-start text-muted">{s.discounts}</caption>
            <tbody>
              {discounts.map((d) => (
                <tr key={d.from} className="border-b border-line last:border-0">
                  <td className="py-1.5">{s.from} {formatMoney(d.from, cur, lang)}</td>
                  <td className="py-1.5 text-end font-bold text-emerald-700">−{d.percent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {hasSchedule && (
        <div>
          <h3 className={h3}>{s.schedule}</h3>
          <table className="w-full text-center" data-testid="schedule">
            <thead>
              <tr className="text-xs text-muted">
                <th className="text-start font-normal" />
                {wd.map((w) => <th key={w} className="px-1 font-normal">{w}</th>)}
              </tr>
            </thead>
            <tbody>
              {([[s.orderDays, c.orderDays], [s.deliveryDays, c.deliveryDays]] as const).map(([label, days]) => (
                <tr key={label} className="border-t border-line">
                  <td className="py-1.5 text-start text-muted">{label}</td>
                  {wd.map((w, i) => (
                    <td key={w} className="px-1">{days.includes(i + 1) ? <span className="inline-block h-5 w-5 bg-brand text-xs leading-5 text-white">✓</span> : <span className="text-slate-300">—</span>}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {c.orderCutoff && <p className="mt-2 text-xs text-muted">{s.cutoff.replace("{t}", c.orderCutoff)}</p>}
        </div>
      )}

      {payments.length > 0 && (
        <div>
          <h3 className={h3}>{s.payment}</h3>
          <ul className="space-y-1">
            {payments.map((p) => (
              <li key={p}>— {dict.cart.paymentMethods[p]}{p === "DEFERRED" && c.deferDays ? ` (${s.days.replace("{n}", String(c.deferDays))})` : ""}</li>
            ))}
          </ul>
        </div>
      )}

      {!compact && c.deliveryRegions.length > 0 && (
        <div>
          <h3 className={h3}>{s.regions}</h3>
          <div className="flex flex-wrap gap-1.5">
            {c.deliveryRegions.map((r) => <span key={r} className="border border-line px-2 py-0.5">{flag(r)} {countryName(r, lang)}</span>)}
          </div>
        </div>
      )}

      {!compact && (
        <div>
          <h3 className={h3}>{s.returns}</h3>
          <p className="whitespace-pre-line text-slate-700">{c.returnPolicy ?? s.returnsDefault}</p>
        </div>
      )}
    </div>
  );
}
