import "server-only";
import { cache } from "react";
import { commissionRate, getSetting } from "@/lib/settings";
import { mergeServices } from "@/lib/trade-costs";
import { db } from "@/lib/db";
import type { PartnerTariff } from "@/lib/partner-rates";
import { costSheet, mergeCostParams, type Sheet } from "@/lib/landed-cost";
import type { Estimate } from "@/lib/delivery";
import type { Duty } from "@/lib/duties";
import type { Rates } from "@/lib/money";
import type { Supply } from "@/lib/lot";

/** Partners' prices approved by the operator and still valid. */
async function approvedRates(): Promise<PartnerTariff[]> {
  const rows = await db.partnerRate.findMany({
    where: { status: "APPROVED", AND: [{ OR: [{ validUntil: null }, { validUntil: { gte: new Date() } }] }, { OR: [{ companyId: null }, { company: { blocked: false } }] }] },
    include: { company: { select: { name: true } } },
  });
  return rows.map((r) => ({ kind: r.kind as PartnerTariff["kind"], unit: r.unit as PartnerTariff["unit"], country: r.country, cityId: r.cityId, hsPrefix: r.hsPrefix, price: Number(r.price), minPrice: r.minPrice == null ? null : Number(r.minPrice), currency: r.currency, validUntil: r.validUntil, partner: r.company?.name ?? r.partnerName ?? "—" }));
}

/** Operator's tariffs for the cost sheet, once per request. */
export const costContext = cache(async () => {
  const [tc, bank, rate, partners] = await Promise.all([getSetting("tradeCosts"), getSetting("bankServices"), commissionRate(), approvedRates()]);
  return { params: mergeCostParams(tc), bank: mergeServices(bank), commissionPct: rate, partners };
});
export type CostContext = Awaited<ReturnType<typeof costContext>>;

/** Days to dispatch: from stock a week (or the lead time), otherwise the months of production. */
export function supplyDays(s: Supply | null | undefined, leadTimeDays?: number | null) {
  if (!s) return leadTimeDays ?? 14;
  if (s.kind === "stock") return leadTimeDays ?? 7;
  if (s.kind === "months" || s.kind === "scaleUp") return s.months * 30;
  return leadTimeDays ?? 30;
}

type P = { originCountry: string; hsCode?: string | null; cargoClass?: string | null; currency: string; leadTimeDays?: number | null; unit?: string };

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
    unit: p.unit,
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
    partners: o.cc.partners,
  });
}
