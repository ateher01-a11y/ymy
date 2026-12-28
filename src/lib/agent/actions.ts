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
import { Prisma, type AgentAction } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { convertKnown } from "@/lib/money";
import { getMoneyRates } from "@/lib/queries";
import { countryCodes } from "@/lib/countries";
import { site } from "@/config/site";
import { lotFor } from "@/lib/lot";
import { acceptedPayments, DELIVERY_METHODS, discounted, minOrderFor, PAYMENT_METHODS } from "@/lib/pricing";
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

/** REST callers may send the usual Idempotency-Key header instead of requestId in the body. */
export function withRequestId(request: Request, body: unknown) {
  const key = request.headers.get("idempotency-key")?.trim().slice(0, 100);
  return key && body && typeof body === "object" && !Array.isArray(body) && !("requestId" in body) ? { ...body, requestId: key } : body;
}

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

/**
 * Whether a money action of this size may run now, or must wait for a person, under the key's limits.
 * Called with the key's row locked; actions still running count as spent.
 */
async function limitCheck(tx: Prisma.TransactionClient, caller: ApiCaller, amountUsd: number | null): Promise<string | null> {
  if (amountUsd == null || amountUsd <= 0) return "unknown_amount";
  if (caller.maxOrderUsd == null) return "no_limit";
  if (amountUsd > caller.maxOrderUsd) return "over_order_limit";
  if (caller.dailyUsd != null) {
    const since = new Date(Date.now() - 86_400_000);
    const used = await tx.agentAction.aggregate({ _sum: { amountUsd: true }, where: { keyId: caller.keyId, status: { in: ["RUNNING", "DONE", "APPROVED"] }, createdAt: { gt: since } } });
    if (Number(used._sum.amountUsd ?? 0) + amountUsd > caller.dailyUsd) return "over_daily_limit";
  }
  return null;
}

const requestId = z.string().trim().min(1).max(100).optional().describe("Your own id of this request. Sending it again returns the first result instead of a second order");

/** What a runner made: the answer, and the notices that go out only after everything is saved. */
type Ran = { result: Record<string, unknown>; after?: () => Promise<void> };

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
  requestId,
});

async function rfqAmountUsd(i: z.infer<typeof rfqInput>) {
  if (!i.targetPrice) return null;
  return convertKnown(i.targetPrice * i.quantity, i.currency.toUpperCase(), "USD", await getMoneyRates());
}

async function runCreateRfq(tx: Prisma.TransactionClient, companyId: string, i: z.infer<typeof rfqInput>): Promise<Ran> {
  const city = resolveCity(i.destination);
  const destCountry = (i.destCountry ?? city?.country ?? "").toUpperCase();
  if (!countryCodes.includes(destCountry)) throw new ToolError("invalid_country", "Give destCountry (ISO code) or a known city");
  const currency = i.currency.toUpperCase();
  if (!(site.currencies as readonly string[]).includes(currency)) throw new ToolError("invalid_currency", `Currency must be one of ${site.currencies.join(", ")}`);
  const category = i.category ? await db.category.findUnique({ where: { slug: i.category } }) : null;
  const rfq = await tx.rfq.create({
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
  return { result: { rfq: rfqOut(rfq as Parameters<typeof rfqOut>[0]), url: `${siteBase()}/en/rfq/${urlKey(rfq)}` } };
}

// ---------- place_order ----------

export const orderInput = z.object({
  product: z.string().min(1).describe("Product slug or id (from search_products)"),
  quantity: z.number().positive().describe("In the product's own unit"),
  delivery: z.enum(DELIVERY_METHODS).default("SUPPLIER").describe("SUPPLIER delivers, CARRIER (buyer's carrier) or PICKUP"),
  address: z.string().trim().max(300).optional().describe("Delivery address (not needed for PICKUP)"),
  payment: z.enum(PAYMENT_METHODS).optional().describe("Payment method the supplier accepts (see get_product); the supplier's first one when omitted"),
  deliveryDate: z.string().optional().describe("Wanted date, YYYY-MM-DD"),
  comment: z.string().max(1000).optional(),
  requestId,
});

async function orderPlan(companyId: string, i: z.infer<typeof orderInput>) {
  const p = await db.product.findFirst({ where: { OR: [{ slug: i.product }, { id: i.product }], published: true, company: { blocked: false } }, include: { company: true, priceTiers: { orderBy: { minQty: "asc" } } } });
  if (!p) throw new ToolError("not_found", "No such product");
  if (p.companyId === companyId) throw new ToolError("own_product", "This is your own product");
  if (i.delivery !== "PICKUP" && (i.address ?? "").length < 5) throw new ToolError("address_required", "Give the delivery address");
  const accepted = acceptedPayments(p.company.paymentMethods);
  const payment = i.payment ?? accepted[0];
  if (!accepted.includes(payment)) throw new ToolError("payment_not_accepted", `The supplier accepts: ${accepted.join(", ")}`);
  const lot = lotFor(p, { qty: i.quantity, unit: "auto" });
  if (!lot) throw new ToolError("no_price", "The product has no price");
  if (lot.belowMoq) throw new ToolError("below_moq", `Minimum order is ${lot.moq} ${p.unit}`);
  if (p.stock != null && Number(p.stock) < i.quantity && !(Number(p.capacityMonth ?? 0) > 0)) throw new ToolError("over_stock", `Only ${Number(p.stock)} ${p.unit} in stock`);
  const rates = await getMoneyRates();
  const min = minOrderFor(p.company, lot.goods, p.currency, rates);
  if (min.below) throw new ToolError("below_min_order", `The supplier's minimum order sum is ${Math.ceil(min.min * 100) / 100} ${p.currency}, this order is ${Math.round(lot.goods * 100) / 100} ${p.currency}`);
  // The supplier's discount for the order sum: the same price a person gets in the cart.
  const { price, total } = discounted(p.company, p.currency, lot.unitPrice, lot.qty, lot.goods, rates);
  return { p, lot, payment, price, total, amountUsd: convertKnown(total, p.currency, "USD", rates) };
}

async function runPlaceOrder(tx: Prisma.TransactionClient, companyId: string, i: z.infer<typeof orderInput>): Promise<Ran> {
  const { p, lot, payment, price, total } = await orderPlan(companyId, i);
  const deal = await tx.deal.create({
    data: {
      buyer: { connect: { id: companyId } },
      seller: { connect: { id: p.companyId } },
      currency: p.currency,
      incoterm: lot.incoterm as Prisma.DealCreateInput["incoterm"],
      goodsTotal: Math.round(total * 100) / 100,
      deliveryMethod: i.delivery,
      deliveryAddress: i.delivery === "PICKUP" ? null : i.address,
      deliveryDate: i.deliveryDate ? new Date(i.deliveryDate) : null,
      paymentMethod: payment,
      buyerComment: i.comment ?? null,
      items: { create: [{ productId: p.id, name: p.name as Prisma.InputJsonValue, sku: p.sku, quantity: new Prisma.Decimal(lot.qty), unit: p.unit, price, oldPrice: price < lot.unitPrice ? lot.unitPrice : null }] },
      events: { create: { status: "NEGOTIATION", note: "order|1 (AI agent)" } },
    },
  });
  return {
    result: {
      dealId: deal.id,
      dealStatus: deal.status,
      goodsTotal: Number(deal.goodsTotal),
      currency: deal.currency,
      url: `${siteBase()}/en/deals/${deal.id}`,
      next: "The supplier confirms the order. Signing the contract and paying are done by a person on the deal page.",
    },
    after: async () => {
      await touchCrmSafe(companyId, deal.sellerId, "deal", "NEGOTIATION", `ordered|${deal.id.slice(-6)}`);
      await touchCrmSafe(deal.sellerId, companyId, "deal", "NEGOTIATION", `order|${deal.id.slice(-6)}`);
      await emit([companyId, deal.sellerId], "deal.status_changed", { dealId: deal.id, status: deal.status });
    },
  };
}

// ---------- gate: run now or wait for a person ----------

const RUNNERS = {
  create_rfq: { schema: rfqInput, amount: (_c: string, i: z.infer<typeof rfqInput>) => rfqAmountUsd(i), run: runCreateRfq },
  place_order: { schema: orderInput, amount: async (c: string, i: z.infer<typeof orderInput>) => (await orderPlan(c, i)).amountUsd, run: runPlaceOrder },
} as const;
export type MoneyTool = keyof typeof RUNNERS;

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const usdOf = (n: number | null) => (n == null ? null : new Prisma.Decimal(Math.round(n * 100) / 100));

/** The same order sent twice within this time without a requestId is taken for a retry of one order. */
const RETRY_MS = 2 * 60_000;

/** Runs the action and writes its result to the journal in one transaction: there is never an order without a record. */
async function execute(actionId: string, tool: MoneyTool, companyId: string, input: never, status: "DONE" | "APPROVED") {
  const ran = await db.$transaction(async (tx) => {
    const r = await RUNNERS[tool].run(tx, companyId, input);
    await tx.agentAction.update({ where: { id: actionId }, data: { status, result: json(r.result) } });
    return r;
  });
  await ran.after?.().catch((e) => console.error("agent action notices", actionId, e));
  return ran.result;
}

const waiting = (a: AgentAction) => ({
  status: "pending_approval",
  actionId: a.id,
  amountUsd: a.amountUsd == null ? null : Math.round(Number(a.amountUsd)),
  reason: a.reason,
  message: "The action waits for a person's approval in Account → AI agents (above the key's limit, or its amount is unknown). Check it with get_action_status.",
  approveUrl: `${siteBase()}/en/account/agents`,
});

/** What a repeated request gets: the outcome of the first one. */
function repeated(a: AgentAction) {
  if (a.status === "PENDING") return { ...waiting(a), repeated: true };
  if (a.status === "DONE" || a.status === "APPROVED") return { status: "done", actionId: a.id, ...((a.result ?? {}) as object), repeated: true };
  if (a.status === "RUNNING") throw new ToolError("in_progress", `This request is still running (action ${a.id}). Check it with get_action_status`);
  throw new ToolError("already_decided", `This request was ${a.status.toLowerCase()} (action ${a.id}). Send a new requestId to try again`);
}

/** Runs a money action within the key's limits, or files it for a person's approval. */
export async function gated(ctx: AgentContext, tool: MoneyTool, raw: unknown) {
  const caller = ctx.caller;
  if (!caller) throw new ToolError("api_key_required", "This action is done for a company: connect with its API key (Account → AI agents).");
  if (!hasScope(caller.scopes, "order")) {
    await journal(ctx, tool, raw, { status: "DENIED", reason: "scope" });
    throw new ToolError("insufficient_scope", 'The key has no "order" permission. A company admin can give it in Account → AI agents.');
  }
  const r = RUNNERS[tool];
  const parsed = r.schema.safeParse(raw);
  if (!parsed.success) throw new ToolError("validation_failed", parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; "));
  const input = parsed.data as never;
  const id = parsed.data.requestId;
  const requestKey = id ? `${tool}:${id}` : null;
  const content = stable({ tool, input: parsed.data });

  const find = () => (requestKey ? db.agentAction.findUnique({ where: { keyId_requestKey: { keyId: caller.keyId, requestKey } } }) : null);
  const first = await find();
  if (first) return sameRequest(first, content, tool);
  const amountUsd = await r.amount(caller.companyId, input);

  // Budget check and reservation under a lock on the key: parallel requests are counted one after another.
  const step = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ApiKey" WHERE id = ${caller.keyId} FOR UPDATE`;
    const before = requestKey
      ? await tx.agentAction.findUnique({ where: { keyId_requestKey: { keyId: caller.keyId, requestKey } } })
      : (await tx.agentAction.findMany({ where: { keyId: caller.keyId, tool, requestKey: null, status: { in: ["RUNNING", "PENDING", "DONE"] }, createdAt: { gt: new Date(Date.now() - RETRY_MS) } }, orderBy: { createdAt: "desc" }, take: 50 })).find((a) => stable({ tool, input: a.input }) === content);
    if (before) return { before };
    const reason = await limitCheck(tx, caller, amountUsd);
    const action = await tx.agentAction.create({
      data: { companyId: caller.companyId, keyId: caller.keyId, via: ctx.via, tool, input: json(input), amountUsd: usdOf(amountUsd), status: reason ? "PENDING" : "RUNNING", reason, client: ctx.client?.slice(0, 200) ?? null, requestKey },
    });
    return { action, reason };
  });
  if (step.before) return sameRequest(step.before, content, tool);
  if (step.reason) return waiting(step.action);
  try {
    return { status: "done", actionId: step.action.id, ...(await execute(step.action.id, tool, caller.companyId, input, "DONE")) };
  } catch (e) {
    await db.agentAction.update({ where: { id: step.action.id }, data: { status: "FAILED", result: { error: (e as Error).message } } });
    throw e;
  }
}

/** JSON with sorted keys, to compare what two requests asked for. */
function stable(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}

function sameRequest(a: AgentAction, content: string, tool: MoneyTool) {
  if (stable({ tool, input: a.input }) !== content) throw new ToolError("request_id_reused", "This requestId was already used for a different request");
  return repeated(a);
}

/** The price may have moved while an action waited: above this rise the person is asked again with the new amount. */
const PRICE_RISE = 1.005;

/** A person approves or rejects an action that waited; approval runs it as the agent asked. */
export async function decide(actionId: string, companyId: string, userId: string, approve: boolean) {
  const a = await db.agentAction.findFirst({ where: { id: actionId, companyId, status: "PENDING" } });
  if (!a) return null;
  const tool = a.tool as MoneyTool;
  const r = RUNNERS[tool];
  if (approve && r) {
    try {
      const now = await r.amount(companyId, r.schema.parse(a.input) as never);
      if (now != null && a.amountUsd != null && now > Number(a.amountUsd) * PRICE_RISE) {
        await db.agentAction.updateMany({ where: { id: a.id, status: "PENDING" }, data: { amountUsd: usdOf(now), reason: "price_changed" } });
        return db.agentAction.findUnique({ where: { id: a.id } });
      }
    } catch (e) {
      // The goods or terms are gone: the action can no longer run.
      await db.agentAction.updateMany({ where: { id: a.id, status: "PENDING" }, data: { status: "FAILED", decidedById: userId, decidedAt: new Date(), result: { error: (e as Error).message } } });
      return db.agentAction.findUnique({ where: { id: a.id } });
    }
  }
  // Claim it first so a double click cannot run it twice.
  const claimed = await db.agentAction.updateMany({ where: { id: a.id, status: "PENDING" }, data: { status: approve ? "RUNNING" : "REJECTED", decidedById: userId, decidedAt: new Date() } });
  if (!claimed.count || !approve) return a;
  try {
    if (!r) throw new Error("unknown tool");
    await execute(a.id, tool, companyId, r.schema.parse(a.input) as never, "APPROVED");
  } catch (e) {
    await db.agentAction.update({ where: { id: a.id }, data: { status: "FAILED", result: { error: (e as Error).message } } });
  }
  return db.agentAction.findUnique({ where: { id: a.id } });
}

export async function actionStatus(ctx: AgentContext, id: string) {
  if (!ctx.caller) throw new ToolError("api_key_required", "Connect with the company's API key");
  const a = await db.agentAction.findFirst({ where: { id, companyId: ctx.caller.companyId } });
  if (!a) throw new ToolError("not_found", "No such action for this company");
  return { id: a.id, tool: a.tool, status: a.status, reason: a.reason, amountUsd: a.amountUsd == null ? null : Number(a.amountUsd), result: a.result, createdAt: a.createdAt, decidedAt: a.decidedAt };
}
