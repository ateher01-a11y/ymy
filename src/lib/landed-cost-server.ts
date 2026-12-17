import "server-only";
import { cache } from "react";
import { commissionRate, getSetting } from "@/lib/settings";
import { mergeServices } from "@/lib/trade-costs";
import { costSheet, mergeCostParams, type Sheet } from "@/lib/landed-cost";
import type { Estimate } from "@/lib/delivery";
import type { Duty } from "@/lib/duties";
import type { Rates } from "@/lib/money";
import type { Supply } from "@/lib/lot";

/** Operator's tariffs for the cost sheet, once per request. */
export const costContext = cache(async () => {
  const [tc, bank, rate] = await Promise.all([getSetting("tradeCosts"), getSetting("bankServices"), commissionRate()]);
  return { params: mergeCostParams(tc), bank: mergeServices(bank), commissionPct: rate };
});
export type CostContext = Awaited<ReturnType<typeof costContext>>;

/** Days to dispatch: from stock a week (or the lead time), otherwise the months of production. */
export function supplyDays(s: Supply | null | undefined, leadTimeDays?: number | null) {
  if (!s) return leadTimeDays ?? 14;
  if (s.kind === "stock") return leadTimeDays ?? 7;
  if (s.kind === "months" || s.kind === "scaleUp") return s.months * 30;
  return leadTimeDays ?? 30;
}

type P = { originCountry: string; hsCode?: string | null; cargoClass?: string | null; currency: string; leadTimeDays?: number | null };

/** Cost sheet for a product lot delivered by the estimate `e` (whose lot quantity is the lot). */
export function productSheet(p: P, o: { goods: number; incoterm: string; e: Estimate; duty: Duty | null; rates: Rates; cc: CostContext; supply?: Supply | null; payment?: string | null; inspection?: boolean }): Sheet {
  return costSheet({
    goods: o.goods,
    currency: p.currency,
    rates: o.rates,
    incoterm: o.incoterm,
    origin: o.e.from.country,
    dest: o.e.city.country,
    hs: p.hsCode,
    qty: o.e.lot.qty,
    tons: o.e.lot.tons,
    freight: { total: o.e.perUnit * o.e.lot.qty, legs: o.e.legs, days: o.e.days },
    duty: o.duty,
    cargo: p.cargoClass,
    payment: o.payment,
    supplyDays: supplyDays(o.supply, p.leadTimeDays),
    inspection: o.inspection,
    commissionPct: o.cc.commissionPct,
    params: o.cc.params,
    bank: o.cc.bank,
  });
}
