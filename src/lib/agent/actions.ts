import { urlKey } from "@/lib/slug";
import { entitySlug } from "@/lib/slug";
import "server-only";
/**
 * What an AI agent may do with money on behalf of a company, and the journal of what it did.
 *
 * - Reading (search, prices, delivery) is open to anyone, no key.
 * - Preparing an order or a tender needs a company key with the "order" scope.
 * - Within the key's limits (per action and per day, USD) the action runs at once; above them, or when the key
 *   has no limit set, it waits in Account → AI agents until a person approves it.
 * - Paying and signing are never done by an agent: the order is created at the negotiation stage, and the
 *   contract signature and payment stay with a person on the deal page.
 */
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { convert } from "@/lib/money";
import { countryCodes } from "@/lib/countries";
import { site } from "@/config/site";
import { lotFor } from "@/lib/lot";
import { acceptedPayments, DELIVERY_METHODS, PAYMENT_METHODS } from "@/lib/pricing";
import { touchCrmSafe } from "@/lib/crm";
import { emit } from "@/lib/webhooks";
import { rfqOut } from "@/lib/api/serialize";
import { hasScope, type ApiCaller } from "@/lib/api/auth";
import { resolveCity, siteBase } from "@/lib/agent/offers";

export type AgentContext = { caller: ApiCaller | null; via: "mcp" | "api" | "assistant"; client?: string | null; lang?: string };

export class ToolError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const usdRates = async () => Object.fromEntries((await db.currencyRate.findMany()).map((r) => [r.quote, Number(r.perUsd)]));

/** Journal entry for any call made with a key (reads included), so the company sees what its agents did. */
export async function journal(ctx: AgentContext, tool: string, input: unknown, data: { status?: string; amountUsd?: number | null; reason?: string | null; result?: unknown } = {}) {
  if (!ctx.caller) return null;
  return db.agentAction.create({
    data: {
      companyId: ctx.caller.companyId,
      keyId: ctx.caller.keyId,
      via: ctx.via,
      tool,
      input: (input ?? {}) as Prisma.InputJsonValue,
      amountUsd: data.amountUsd == null ? null : new Prisma.Decimal(Math.round(data.amountUsd * 100) / 100),
      status: data.status ?? "DONE",
      reason: data.reason ?? null,
      result: data.result == null ? undefined : (JSON.parse(JSON.stringify(data.result)) as Prisma.InputJsonValue),
      client: ctx.client?.slice(0, 200) ?? null,
    },
  });
}

/** Whether a money action of this size may run now, or must wait for a person, under the key's limits. */
async function limitCheck(caller: ApiCaller, amountUsd: number | null): Promise<string | null> {
  if (amountUsd == null || amountUsd <= 0) return null;
  if (caller.maxOrderUsd == null) return "no_limit";
  if (amountUsd > caller.maxOrderUsd) return "over_order_limit";
  if (caller.dailyUsd != null) {
    const since = new Date(Date.now() - 86_400_000);
    const used = await db.agentAction.aggregate({ _sum: { amountUsd: true }, where: { keyId: caller.keyId, status: { in: ["DONE", "APPROVED"] }, createdAt: { gt: since } } });
    if (Number(used._sum.amountUsd ?? 0) + amountUsd > caller.dailyUsd) return "over_daily_limit";
  }
  return null;
}

// ---------- create_rfq ----------

export const rfqInput = z.object({
  title: z.string().trim().min(5).max(200).describe("What is needed, e.g. 'Rebar A500C 12 mm'"),
  quantity: z.number().positive(),
  unit: z.string().trim().min(1).max(20).describe("t, kg, pcs, m3, m2, m, set"),
  destination: z.string().trim().min(2).max(120).describe("Delivery city (name or id from list_cities)"),
  destCountry: z.string().length(2).optional().describe("ISO country of delivery; found from the city when omitted"),
  targetPrice: z.number().positive().optional().describe("Target price per unit"),
  currency: z.string().length(3).default("USD"),
  category: z.string().optional().describe("Category slug from list_categories"),
  description: z.string().max(8000).optional(),
  incoterms: z.array(z.enum(["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"])).default([]),
  format: z.enum(["SEALED", "OPEN_AUCTION", "LONG_TERM"]).default("SEALED").describe("SEALED bids, OPEN_AUCTION (reverse auction, price goes down) or LONG_TERM framework contract"),
  closesInDays: z.number().int().min(1).max(90).default(14),
  deliverBy: z.string().optional().describe("Wanted delivery date, YYYY-MM-DD"),
});

async function rfqAmountUsd(i: z.infer<typeof rfqInput>) {
  if (!i.targetPrice) return null;
  return convert(i.targetPrice * i.quantity, i.currency.toUpperCase(), "USD", await usdRates());
}

async function runCreateRfq(companyId: string, i: z.infer<typeof rfqInput>) {
  const city = resolveCity(i.destination);
  const destCountry = (i.destCountry ?? city?.country ?? "").toUpperCase();
  if (!countryCodes.includes(destCountry)) throw new ToolError("invalid_country", "Give destCountry (ISO code) or a known city");
  const currency = i.currency.toUpperCase();
  if (!(site.currencies as readonly string[]).includes(currency)) throw new ToolError("invalid_currency", `Currency must be one of ${site.currencies.join(", ")}`);
  const category = i.category ? await db.category.findUnique({ where: { slug: i.category } }) : null;
  const rfq = await db.rfq.create({
    data: {
      buyerId: companyId,
      slug: entitySlug(i.title),
      title: i.title,
      description: [i.description, i.deliverBy ? `Delivery by ${i.deliverBy}` : null].filter(Boolean).join("\n\n") || null,
      categoryId: category?.id,
      quantity: new Prisma.Decimal(i.quantity),
      unit: i.unit,
      destination: city ? city.en : i.destination,
      destCountry,
      targetPrice: i.targetPrice ? new Prisma.Decimal(i.targetPrice) : null,
      currency,
      format: i.format,
      incoterms: i.incoterms,
      closesAt: new Date(Date.now() + i.closesInDays * 86_400_000),
      verifiedOnly: true,
    },
    include: { category: true },
  });
  return { rfq: rfqOut(rfq as Parameters<typeof rfqOut>[0]), url: `${siteBase()}/en/rfq/${urlKey(rfq)}` };
}

// ---------- place_order ----------

export const orderInput = z.object({
  product: z.string().min(1).describe("Product slug or id (from search_products)"),
  quantity: z.number().positive().describe("In the product's own unit"),
  delivery: z.enum(DELIVERY_METHODS).default("SUPPLIER").describe("SUPPLIER delivers, CARRIER (buyer's carrier) or PICKUP"),
  address: z.string().trim().max(300).optional().describe("Delivery address (not needed for PICKUP)"),
  payment: z.enum(PAYMENT_METHODS).default("SAFE_DEAL").describe("Payment method the supplier accepts; SAFE_DEAL = escrow"),
  deliveryDate: z.string().optional().describe("Wanted date, YYYY-MM-DD"),
  comment: z.string().max(1000).optional(),
});

async function orderPlan(companyId: string, i: z.infer<typeof orderInput>) {
  const p = await db.product.findFirst({ where: { OR: [{ slug: i.product }, { id: i.product }], published: true, company: { blocked: false } }, include: { company: true, priceTiers: { orderBy: { minQty: "asc" } } } });
  if (!p) throw new ToolError("not_found", "No such product");
  if (p.companyId === companyId) throw new ToolError("own_product", "This is your own product");
  if (i.delivery !== "PICKUP" && (i.address ?? "").length < 5) throw new ToolError("address_required", "Give the delivery address");
  if (!acceptedPayments(p.company.paymentMethods).includes(i.payment)) throw new ToolError("payment_not_accepted", `The supplier accepts: ${acceptedPayments(p.company.paymentMethods).join(", ")}`);
  const lot = lotFor(p, { qty: i.quantity, unit: "auto" });
  if (!lot) throw new ToolError("no_price", "The product has no price");
  if (lot.belowMoq) throw new ToolError("below_moq", `Minimum order is ${lot.moq} ${p.unit}`);
  if (p.stock != null && Number(p.stock) < i.quantity && !(Number(p.capacityMonth ?? 0) > 0)) throw new ToolError("over_stock", `Only ${Number(p.stock)} ${p.unit} in stock`);
  const amountUsd = convert(lot.goods, p.currency, "USD", await usdRates());
  return { p, lot, amountUsd };
}

async function runPlaceOrder(companyId: string, i: z.infer<typeof orderInput>) {
  const { p, lot } = await orderPlan(companyId, i);
  const deal = await db.deal.create({
    data: {
      buyer: { connect: { id: companyId } },
      seller: { connect: { id: p.companyId } },
      currency: p.currency,
      incoterm: lot.incoterm as Prisma.DealCreateInput["incoterm"],
      goodsTotal: Math.round(lot.goods * 100) / 100,
      deliveryMethod: i.delivery,
      deliveryAddress: i.delivery === "PICKUP" ? null : i.address,
      deliveryDate: i.deliveryDate ? new Date(i.deliveryDate) : null,
      paymentMethod: i.payment,
      buyerComment: i.comment ?? null,
      items: { create: [{ productId: p.id, name: p.name as Prisma.InputJsonValue, sku: p.sku, quantity: new Prisma.Decimal(lot.qty), unit: p.unit, price: lot.unitPrice }] },
      events: { create: { status: "NEGOTIATION", note: "order|1 (AI agent)" } },
    },
  });
  await touchCrmSafe(companyId, deal.sellerId, "deal", "NEGOTIATION", `ordered|${deal.id.slice(-6)}`);
  await touchCrmSafe(deal.sellerId, companyId, "deal", "NEGOTIATION", `order|${deal.id.slice(-6)}`);
  await emit([companyId, deal.sellerId], "deal.status_changed", { dealId: deal.id, status: deal.status });
  return {
    dealId: deal.id,
    dealStatus: deal.status,
    goodsTotal: Number(deal.goodsTotal),
    currency: deal.currency,
    url: `${siteBase()}/en/deals/${deal.id}`,
    next: "The supplier confirms the order. Signing the contract and paying are done by a person on the deal page.",
  };
}

// ---------- gate: run now or wait for a person ----------

const RUNNERS = {
  create_rfq: { schema: rfqInput, amount: (_c: string, i: z.infer<typeof rfqInput>) => rfqAmountUsd(i), run: runCreateRfq },
  place_order: { schema: orderInput, amount: async (c: string, i: z.infer<typeof orderInput>) => (await orderPlan(c, i)).amountUsd, run: runPlaceOrder },
} as const;
export type MoneyTool = keyof typeof RUNNERS;

/** Runs a money action within the key's limits, or files it for a person's approval. */
export async function gated(ctx: AgentContext, tool: MoneyTool, raw: unknown) {
  const caller = ctx.caller;
  if (!caller) throw new ToolError("api_key_required", "This action is done for a company: connect with its API key (Account → AI agents).");
  if (!hasScope(caller.scopes, "order")) {
    await journal(ctx, tool, raw, { status: "DENIED", reason: "scope" });
    throw new ToolError("insufficient_scope", 'The key is read-only. A company admin can give it the "order" permission.');
  }
  const r = RUNNERS[tool];
  const parsed = r.schema.safeParse(raw);
  if (!parsed.success) throw new ToolError("validation_failed", parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; "));
  const input = parsed.data as never;
  const amountUsd = await r.amount(caller.companyId, input);
  const reason = await limitCheck(caller, amountUsd);
  if (reason) {
    const a = await journal(ctx, tool, input, { status: "PENDING", amountUsd, reason });
    return {
      status: "pending_approval",
      actionId: a!.id,
      amountUsd: amountUsd == null ? null : Math.round(amountUsd),
      reason,
      message: "Above this key's limit: the action waits for a person's approval in Account → AI agents. Check it with get_action_status.",
      approveUrl: `${siteBase()}/en/account/agents`,
    };
  }
  try {
    const result = await r.run(caller.companyId, input);
    const a = await journal(ctx, tool, input, { status: "DONE", amountUsd, result });
    return { status: "done", actionId: a!.id, ...result };
  } catch (e) {
    await journal(ctx, tool, input, { status: "FAILED", amountUsd, result: { error: (e as Error).message } });
    throw e;
  }
}

/** A person approves or rejects an action that waited; approval runs it as the agent asked. */
export async function decide(actionId: string, companyId: string, userId: string, approve: boolean) {
  const a = await db.agentAction.findFirst({ where: { id: actionId, companyId, status: "PENDING" } });
  if (!a) return null;
  // Claim it first so a double click cannot run it twice.
  const claimed = await db.agentAction.updateMany({ where: { id: a.id, status: "PENDING" }, data: { status: approve ? "APPROVED" : "REJECTED", decidedById: userId, decidedAt: new Date() } });
  if (!claimed.count || !approve) return a;
  const r = RUNNERS[a.tool as MoneyTool];
  try {
    const result = r ? await r.run(companyId, r.schema.parse(a.input) as never) : { error: "unknown tool" };
    return db.agentAction.update({ where: { id: a.id }, data: { result: JSON.parse(JSON.stringify(result)) } });
  } catch (e) {
    return db.agentAction.update({ where: { id: a.id }, data: { status: "FAILED", result: { error: (e as Error).message } } });
  }
}

export async function actionStatus(ctx: AgentContext, id: string) {
  if (!ctx.caller) throw new ToolError("api_key_required", "Connect with the company's API key");
  const a = await db.agentAction.findFirst({ where: { id, companyId: ctx.caller.companyId } });
  if (!a) throw new ToolError("not_found", "No such action for this company");
  return { id: a.id, tool: a.tool, status: a.status, reason: a.reason, amountUsd: a.amountUsd == null ? null : Number(a.amountUsd), result: a.result, createdAt: a.createdAt, decidedAt: a.decidedAt };
}
