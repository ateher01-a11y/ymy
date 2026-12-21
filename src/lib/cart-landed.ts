import "server-only";
import { deliveryContext, estimateDelivery } from "@/lib/delivery";
import { costContext, productSheet } from "@/lib/landed-cost-server";
import { getDuty } from "@/lib/duties-server";
import { convert as convertTo, type Rates } from "@/lib/money";
import type { groupLines } from "@/lib/cart";

type Groups = ReturnType<typeof groupLines>;
export type GroupShipping = { sum: number; other: number; days: number; missing: boolean };

/**
 * Delivery to the buyer's saved city, estimated per supplier order: the buyer's freight and the other
 * buyer costs (insurance, customs, bank, documents) on each line's Incoterms, in the order's currency.
 * Null context when no city is chosen. Shared by the cart and the checkout so both show the same numbers.
 */
export async function cartShipping(groups: Groups, rates: Rates) {
  const ctx = await deliveryContext();
  if (!ctx) return { ctx: null, shipping: new Map<string, GroupShipping>() };
  const cc = await costContext();
  const duties = new Map(await Promise.all(groups.flatMap((g) => g.rows.map(async (r) => [r.l.product.id, await getDuty(ctx.to.country, r.l.product.originCountry, r.l.product.hsCode)] as const))));
  const shipping = new Map<string, GroupShipping>(groups.map((g) => {
    let sum = 0, other = 0, days = 0, missing = false;
    for (const row of g.rows) {
      const line = row.l;
      const e = estimateDelivery(line.product, ctx.to, ctx.rates, ctx.offers, ctx.card, Number(line.quantity));
      if (!e) { missing = true; continue; }
      const sh = productSheet(line.product, { goods: row.total, incoterm: row.incoterm, e, duty: duties.get(line.product.id) ?? null, rates: ctx.rates, cc });
      const freight = sh.lines.filter((x) => x.group === "transport" && x.payer === "buyer").reduce((a, x) => a + (x.amount ?? 0), 0);
      sum += convertTo(freight, e.currency, g.currency, rates);
      other += convertTo(sh.buyerExtra - freight, e.currency, g.currency, rates);
      days = Math.max(days, e.days);
    }
    return [g.key, { sum: Math.round(sum * 100) / 100, other: Math.round(other * 100) / 100, days, missing }];
  }));
  return { ctx, shipping };
}
