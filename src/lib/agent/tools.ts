import "server-only";
import { urlKey } from "@/lib/slug";
/**
 * The tools AI agents get: one list served over MCP (/api/mcp), as REST (/api/v1/agent/tools/{name})
 * and described in OpenAPI. Reading tools are public; ordering tools need a company key.
 */
import { z } from "zod";
import { db } from "@/lib/db";
import { hasLocale, t, type Locale } from "@/lib/i18n";
import { CITIES, cityName } from "@/lib/geo";
import { countryName } from "@/lib/money";
import { QTY_UNITS } from "@/lib/lot";
import { acceptedPayments } from "@/lib/pricing";
import { hasScope } from "@/lib/api/auth";
import { findOffers, productOffer, resolveCity, siteBase } from "@/lib/agent/offers";
import { parseRequest } from "@/lib/agent/parse";
import { readWithModel } from "@/lib/agent/llm";
import { actionStatus, gated, journal, orderInput, rfqInput, ToolError, type AgentContext } from "@/lib/agent/actions";
import { type GoodsCategory, categoryChildren, findGoods, goodsTree, inCategory, productCounts } from "@/lib/goods";

type Annotations = { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
type Tool = {
  name: string;
  title: string;
  description: string;
  input: z.ZodType;
  access: "public" | "read" | "order";
  annotations: Annotations;
  run: (args: never, ctx: AgentContext) => Promise<unknown>;
};

const READ: Annotations = { readOnlyHint: true, openWorldHint: false };
const langOf = (v: unknown): Locale => (typeof v === "string" && hasLocale(v) ? v : "en");
const lang = z.string().optional().describe("Language of names and links: en, ru, zh, de, es, it, fr, tr, ar, pt");
const unit = z.enum(QTY_UNITS).optional().describe("Unit of the quantity: t, kg, pcs, m3, m2, m, set (converted to the product's unit)");
const city = z.string().optional().describe("Buyer's delivery city: name in any language or id from list_cities. Gives the full delivered price.");
const currency = z.string().length(3).optional().describe("Currency for totals, default USD");

const searchInput = z.object({
  query: z.string().optional().describe("Product words, e.g. 'rebar A500C', 'арматура', 'PET granules'"),
  category: z.string().optional().describe("Category slug from list_categories"),
  origin_country: z.string().length(2).optional().describe("ISO country of origin"),
  quantity: z.number().positive().optional().describe("Lot size: price tier, minimum order and delivery are counted for it"),
  unit,
  deliver_to: city,
  deadline: z.string().optional().describe("Needed by, YYYY-MM-DD: offers that make it come first"),
  currency,
  verified_only: z.boolean().optional(),
  in_stock: z.boolean().optional(),
  sort: z.enum(["landed", "price", "fastest", "relevance"]).optional().describe("landed = cheapest delivered price (default when a city is given)"),
  limit: z.number().int().min(1).max(50).optional(),
  lang,
});

const requestInput = z.object({
  request: z.string().min(3).max(1000).describe("The buyer's need in plain words, any language: 'нужно 500 т арматуры в Казань до марта', 'need 2000 pcs steel pipes to Hamburg by May'"),
  currency,
  limit: z.number().int().min(1).max(20).optional(),
  lang,
});

async function understand(text: string) {
  const rule = parseRequest(text);
  const ai = await readWithModel(text).catch(() => null);
  if (!ai) return { ...rule, by: "rules" as const };
  return {
    ...rule,
    query: ai.product || rule.query,
    words: ai.product ? ai.product.split(/\s+/).filter((w) => w.length >= 2) : rule.words,
    qty: ai.quantity ?? rule.qty,
    unit: ai.unit ?? rule.unit,
    city: resolveCity(ai.city) ?? rule.city,
    deadline: ai.deadline ? new Date(ai.deadline) : rule.deadline,
    by: "model" as const,
  };
}

/** The buyer's own words make the tender title: "нужно 500 т арматуры в Казань" → "500 т арматуры в Казань". */
function tenderTitle(text: string) {
  const s = text.trim().replace(/^(нужн[оаы]?|надо|требуется|купим|куплю|закупаем|ищем|ищу|хотим купить|we need|i need|need|looking for|buy)[\s,:]+/i, "").slice(0, 120);
  return (s.charAt(0).toUpperCase() + s.slice(1)).padEnd(5, ".");
}

/** Free-text request → understood terms + ranked offers + a ready tender draft. Used by the site assistant too. */
export async function answerRequest(text: string, o: { lang?: Locale; currency?: string; limit?: number } = {}) {
  const l = o.lang ?? "en";
  const u = await understand(text);
  const r = await findOffers({ words: u.words, qty: u.qty, unit: u.unit ?? "auto", city: u.city?.id, deadline: u.deadline, currency: o.currency, limit: o.limit ?? 8, lang: l });
  const base = siteBase();
  const rfqDraft = {
    title: tenderTitle(text),
    quantity: u.qty,
    unit: u.unit ?? "t",
    destination: u.city ? cityName(u.city, l) : null,
    destCountry: u.city?.country ?? null,
    deliverBy: u.deadline?.toISOString().slice(0, 10) ?? null,
  };
  const qs = new URLSearchParams(Object.entries({ title: rfqDraft.title, quantity: rfqDraft.quantity ?? "", unit: rfqDraft.unit, destination: rfqDraft.destination ?? "", destCountry: rfqDraft.destCountry ?? "", deliverBy: rfqDraft.deliverBy ?? "" }).filter(([, v]) => v !== "").map(([k, v]) => [k, String(v)]));
  return {
    understood: {
      product: u.query,
      quantity: u.qty,
      unit: u.unit,
      city: u.city ? { id: u.city.id, name: cityName(u.city, l), country: u.city.country } : null,
      deadline: u.deadline?.toISOString().slice(0, 10) ?? null,
      readBy: u.by,
    },
    total: r.total,
    offers: r.offers,
    rfqDraft: { ...rfqDraft, formUrl: `${base}/${l}/rfq/new?${qs}` },
    hint: r.city ? "Totals include delivery to the city, duties and trade costs (estimates; VAT shown apart)." : "Name a delivery city to get the delivered price.",
  };
}

export const TOOLS: Tool[] = [
  {
    name: "find_best_offers",
    title: "Find and compare offers for a purchase request",
    description:
      "Understands a buyer's request in plain words (product, quantity, delivery city, deadline), finds matching offers from all suppliers, prices each for that quantity and delivers it to the city (freight, duties, port and bank costs), and ranks them by full delivered price, deadline first. Also returns a draft tender to post if nothing fits. Start here.",
    input: requestInput,
    access: "public",
    annotations: READ,
    run: (a: z.infer<typeof requestInput>) => answerRequest(a.request, { lang: langOf(a.lang), currency: a.currency, limit: a.limit }),
  },
  {
    name: "search_products",
    title: "Search the catalog",
    description: "Searches products of all suppliers by words, category and origin. With quantity and deliver_to, each result has the lot price and the full delivered price ('landed') with its cost lines and ready-by date. Results with example: true are invented samples, not real offers.",
    input: searchInput,
    access: "public",
    annotations: READ,
    run: async (a: z.infer<typeof searchInput>) => {
      const r = await findOffers({ query: a.query, category: a.category, origin: a.origin_country, qty: a.quantity, unit: a.unit ?? "auto", city: a.deliver_to, deadline: a.deadline ? new Date(a.deadline) : null, currency: a.currency, verifiedOnly: a.verified_only, inStock: a.in_stock, sort: a.sort, limit: a.limit, lang: langOf(a.lang) });
      if (a.deliver_to && !r.city) return { ...r, warning: "Unknown city: use list_cities" };
      return r;
    },
  },
  {
    name: "get_product",
    title: "Product details and delivered price",
    description: "One product: description, characteristics, certificates, price tiers, stock and capacity, supplier terms; with quantity and deliver_to, the full cost sheet to that city.",
    input: z.object({ product: z.string().describe("Slug or id"), quantity: z.number().positive().optional(), unit, deliver_to: city, currency, lang }),
    access: "public",
    annotations: READ,
    run: async (a: { product: string; quantity?: number; unit?: (typeof QTY_UNITS)[number]; deliver_to?: string; currency?: string; lang?: string }) => {
      const l = langOf(a.lang);
      const r = await productOffer(a.product, { qty: a.quantity, unit: a.unit ?? "auto", city: a.deliver_to, currency: a.currency, lang: l });
      if (!r) throw new ToolError("not_found", "No such product");
      const p = r.product;
      return {
        ...r.offer,
        description: t(p.description, l),
        attributes: p.attributes,
        certificates: p.certificates,
        images: p.images.map((x) => (x.startsWith("http") ? x : `${siteBase()}${x}`)),
        leadTimeDays: p.leadTimeDays,
        incoterms: p.incoterms,
        capacityPerMonth: p.capacityMonth == null ? null : Number(p.capacityMonth),
        unitWeightKg: p.unitWeightKg == null ? null : Number(p.unitWeightKg),
        supplierTerms: { payments: acceptedPayments(p.company.paymentMethods), deferDays: p.company.deferDays, minOrder: p.company.minOrder == null ? null : Number(p.company.minOrder), deliveryRegions: p.company.deliveryRegions, returnPolicy: p.company.returnPolicy },
      };
    },
  },
  {
    name: "list_categories",
    title: "Catalog categories",
    description: "The catalog tree: sections → groups → goods (raw materials, semi-finished and finished products) with HS codes and product counts. Without arguments: the sections. parent: what is inside a section or group, or one item's raw materials and uses. query: find goods by name in any language or by HS code. Any slug works as a category in other tools.",
    input: z.object({ parent: z.string().optional().describe("Slug of a section, group or item"), query: z.string().optional(), lang }),
    access: "public",
    annotations: READ,
    run: async (a: { parent?: string; query?: string; lang?: string }) => {
      const l = langOf(a.lang);
      const [tree, counts] = await Promise.all([goodsTree(), productCounts()]);
      const row = (c: GoodsCategory) => ({ slug: c.slug, name: t(c.name, l), products: counts.get(c.slug) ?? 0, ...(c.hsCodes.length ? { hsCodes: c.hsCodes, unit: c.unit } : {}), url: `${siteBase()}/${l}/catalog/${c.slug}` });
      if (a.query) return findGoods(tree, a.query, 50).map(row);
      if (!a.parent) return tree.sections.map(row);
      const c = tree.bySlug.get(a.parent);
      if (!c) throw new ToolError("not_found", "No such category");
      return { ...row(c), path: tree.path(c.slug).map((x) => x.slug), items: categoryChildren(tree, c.slug).map(row), madeFrom: tree.madeFrom(c).map(row), usedFor: tree.usedFor(c).map(row) };
    },
  },
  {
    name: "list_cities",
    title: "Delivery cities and ports",
    description: "Cities and ports the portal can price delivery to (ids for deliver_to).",
    input: z.object({ query: z.string().optional(), country: z.string().length(2).optional(), lang }),
    access: "public",
    annotations: READ,
    run: async (a: { query?: string; country?: string; lang?: string }) => {
      const q = a.query?.toLowerCase();
      return CITIES.filter((c) => (!a.country || c.country === a.country.toUpperCase()) && (!q || c.en.toLowerCase().includes(q) || c.ru.toLowerCase().includes(q) || c.id.includes(q)))
        .slice(0, 100)
        .map((c) => ({ id: c.id, name: cityName(c, langOf(a.lang)), country: c.country, port: !!c.port }));
    },
  },
  {
    name: "get_supplier",
    title: "Supplier profile",
    description: "A supplier's profile: country, verification, rating from completed deals, terms of work (payment, minimum order, regions) and its goods count.",
    input: z.object({ id: z.string(), lang }),
    access: "public",
    annotations: READ,
    run: async (a: { id: string; lang?: string }) => {
      const l = langOf(a.lang);
      const c = await db.company.findFirst({ where: { id: a.id, blocked: false }, include: { _count: { select: { products: { where: { published: true } } } } } });
      if (!c) throw new ToolError("not_found", "No such company");
      return {
        id: c.id, name: c.name, example: c.demo, type: c.type, country: countryName(c.country, l), city: c.city, verified: c.verified, rating: c.rating == null ? null : Number(c.rating), dealsDone: c.dealsDone,
        description: t(c.description, l), website: c.website, products: c._count.products,
        terms: { payments: acceptedPayments(c.paymentMethods), deferDays: c.deferDays, minOrder: c.minOrder == null ? null : Number(c.minOrder), currency: c.termsCurrency, deliveryRegions: c.deliveryRegions, returnPolicy: c.returnPolicy },
        url: `${siteBase()}/${l}/companies/${urlKey(c)}`,
      };
    },
  },
  {
    name: "list_tenders",
    title: "Open tenders",
    description: "Open purchase tenders (requests for quotes and reverse auctions) that suppliers can bid on.",
    input: z.object({ query: z.string().optional(), category: z.string().optional(), dest_country: z.string().length(2).optional(), limit: z.number().int().min(1).max(50).optional(), lang }),
    access: "public",
    annotations: READ,
    run: async (a: { query?: string; category?: string; dest_country?: string; limit?: number; lang?: string }) => {
      const rows = await db.rfq.findMany({
        where: { status: "OPEN", closesAt: { gt: new Date() }, buyer: { blocked: false }, ...(a.category ? { category: inCategory(a.category) } : {}), ...(a.dest_country ? { destCountry: a.dest_country.toUpperCase() } : {}), ...(a.query ? { title: { contains: a.query, mode: "insensitive" as const } } : {}) },
        include: { category: true, buyer: { select: { demo: true } }, _count: { select: { bids: true } } },
        orderBy: { closesAt: "asc" },
        take: a.limit ?? 20,
      });
      return rows.map((r) => ({ id: r.id, example: r.buyer.demo, title: r.title, quantity: Number(r.quantity), unit: r.unit, destination: r.destination, destCountry: r.destCountry, format: r.format, closesAt: r.closesAt, bids: r._count.bids, url: `${siteBase()}/${langOf(a.lang)}/rfq/${urlKey(r)}` }));
    },
  },
  {
    name: "get_account",
    title: "Who am I",
    description: "The company of the API key, the key's permissions and money limits.",
    input: z.object({}),
    access: "read",
    annotations: READ,
    run: async (_a: object, ctx: AgentContext) => {
      const c = await db.company.findUnique({ where: { id: ctx.caller!.companyId } });
      return { company: { id: c?.id, name: c?.name, country: c?.country, verified: c?.verified }, permissions: ctx.caller!.scopes, canOrder: hasScope(ctx.caller!.scopes, "order"), limits: { perActionUsd: ctx.caller!.maxOrderUsd, perDayUsd: ctx.caller!.dailyUsd }, rules: "Above the limits an action waits for a person. Paying and signing are always done by a person." };
    },
  },
  {
    name: "create_rfq",
    title: "Post a purchase tender",
    description: "Posts a tender for the key's company so suppliers send offers. Within the key's money limit (target price × quantity) it is published at once; otherwise it waits for a person's approval (status pending_approval).",
    input: rfqInput,
    access: "order",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    run: (a: unknown, ctx: AgentContext) => gated(ctx, "create_rfq", a),
  },
  {
    name: "place_order",
    title: "Order a product",
    description: "Orders a product for the key's company: creates an order with the supplier at the negotiation stage. Within the key's limits it is sent at once; above them it waits for a person. Paying and signing the contract are always done by a person on the deal page.",
    input: orderInput,
    access: "order",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    run: (a: unknown, ctx: AgentContext) => gated(ctx, "place_order", a),
  },
  {
    name: "get_action_status",
    title: "Status of an agent action",
    description: "Whether an order or tender that waited for approval was approved, rejected or done, with its result.",
    input: z.object({ action_id: z.string() }),
    access: "read",
    annotations: READ,
    run: (a: { action_id: string }, ctx: AgentContext) => actionStatus(ctx, a.action_id),
  },
  {
    name: "list_my_orders",
    title: "My orders and deals",
    description: "Deals of the key's company as buyer or seller, with stage and totals.",
    input: z.object({ status: z.string().optional(), limit: z.number().int().min(1).max(100).optional() }),
    access: "read",
    annotations: READ,
    run: async (a: { status?: string; limit?: number }, ctx: AgentContext) => {
      const id = ctx.caller!.companyId;
      const rows = await db.deal.findMany({ where: { OR: [{ buyerId: id }, { sellerId: id, approval: null }], ...(a.status ? { status: a.status as never } : {}) }, include: { buyer: true, seller: true }, orderBy: { createdAt: "desc" }, take: a.limit ?? 20 });
      return rows.map((d) => ({ id: d.id, status: d.status, role: d.buyerId === id ? "buyer" : "seller", counterparty: d.buyerId === id ? d.seller.name : d.buyer.name, goodsTotal: Number(d.goodsTotal), currency: d.currency, createdAt: d.createdAt, url: `${siteBase()}/en/deals/${d.id}` }));
    },
  },
];

export const toolByName = new Map(TOOLS.map((x) => [x.name, x]));

/** JSON Schema of a tool's input (draft 2020-12), as MCP and OpenAPI want it. */
export function inputSchema(tool: Tool) {
  const s = z.toJSONSchema(tool.input, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

/** Runs a tool by name: checks access, validates input, journals calls made with a key. */
export async function callTool(name: string, args: unknown, ctx: AgentContext) {
  const tool = toolByName.get(name);
  if (!tool) throw new ToolError("unknown_tool", `No tool "${name}"`);
  if (tool.access !== "public") {
    if (!ctx.caller) throw new ToolError("api_key_required", "This tool works for a company: send its API key (Authorization: Bearer ymy_…). Keys: Account → AI agents.");
    if (!hasScope(ctx.caller.scopes, tool.access)) throw new ToolError("insufficient_scope", `The key lacks the "${tool.access}" permission`);
  }
  const parsed = tool.input.safeParse(args ?? {});
  if (!parsed.success) throw new ToolError("validation_failed", parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; "));
  const result = await tool.run(parsed.data as never, ctx);
  // Money tools write their own journal entry (with amount and status); log the rest when a key was used.
  if (tool.access !== "order") await journal(ctx, name, parsed.data, { status: "DONE" }).catch(() => null);
  return result;
}
