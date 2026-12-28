import { WEBHOOK_EVENTS } from "@/lib/webhooks";
import { inputSchema, TOOLS } from "@/lib/agent/tools";

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object) => ({ "application/json": { schema } });
const ok = (schema: object, description = "OK") => ({ description, content: json(schema) });
const list = (item: string) => ({ type: "object", properties: { data: { type: "array", items: ref(item) }, total: { type: "integer" }, limit: { type: "integer" }, offset: { type: "integer" } } });
const one = (item: string) => ({ type: "object", properties: { data: ref(item) } });
const paging = [
  { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 200 } },
  { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
];
const q = (name: string, description: string) => ({ name, in: "query", description, schema: { type: "string" } });
const idParam = { name: "id", in: "path", required: true, schema: { type: "string" } };
const errors = {
  "401": { description: "Missing or invalid API key", content: json(ref("Error")) },
  "403": { description: "Key lacks the scope or the company type does not allow it", content: json(ref("Error")) },
  "422": { description: "Validation failed", content: json(ref("Error")) },
};
const read = [{ apiKey: ["read"] }];
const order = [{ apiKey: ["order"] }];
const write = [{ apiKey: ["write"] }];

/** OpenAPI 3.1 description of /api/v1, served at /api/v1/openapi.json. */
export function openapi(baseUrl: string) {
  const doc = spec(baseUrl);
  // Agent tools: one operation each, with the tool's JSON Schema as the body.
  const paths = doc.paths as Record<string, Record<string, Record<string, unknown>>>;
  paths["/agent/tools"] = { get: { operationId: "listAgentTools", summary: "Agent tools with their input schemas (same as MCP tools/list). No key", security: [], responses: { "200": ok({ type: "object" }) } } };
  for (const t of TOOLS) {
    paths[`/agent/tools/${t.name}`] = {
      post: {
        operationId: t.name.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
        summary: t.title,
        description: t.description,
        tags: ["AI agents"],
        security: t.access === "public" ? [{}, ...read] : t.access === "order" ? order : read,
        "x-agent-annotations": t.annotations,
        requestBody: { required: true, content: json(inputSchema(t)) },
        responses: { "200": ok({ type: "object", properties: { data: {} } }), ...errors },
      },
    };
  }
  // Stable operationIds for every other operation, so agents and code generators can name them.
  for (const [path, ops] of Object.entries(paths)) {
    for (const [method, op] of Object.entries(ops)) {
      if (op.operationId) continue;
      const words = path.split("/").filter(Boolean).map((w) => (w.startsWith("{") ? "By" + w.slice(1, -1).replace(/^\w/, (c) => c.toUpperCase()) : w.replace(/[-_.](\w)/g, (_, c: string) => c.toUpperCase()).replace(/^\w/, (c) => c.toUpperCase())));
      op.operationId = method + words.join("");
    }
  }
  return doc;
}

function spec(baseUrl: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "YMY B2B marketplace API",
      version: "1.0.0",
      description:
        "Open REST API for manufacturers, suppliers, buyers and carriers: products, stock and prices, tenders and bids, deals, payments status, routes and cargo tracking. " +
        "Connect any ERP, CRM, WMS or TMS (1C, SAP, Odoo, Bitrix24, amoCRM, own systems) without a special connector. " +
        "Authenticate with a company API key: `Authorization: Bearer ymy_…`. Keys are created in Account → Integrations with read and/or write scope. " +
        "Errors look like `{ error: { code, message } }`. Outgoing webhooks are signed: `x-ymy-signature: sha256=HMAC_SHA256(secret, raw body)`.\n\n" +
        "**AI agents.** The `/agent/tools/*` operations are the portal's agent tools (the same as the MCP server at `/api/mcp`). Reading tools need no key. " +
        "Scopes: `read` (your company's data), `write` (catalog, stock, routes), `order` (orders and tenders; `write` also grants it). " +
        "Agent keys (Account → AI agents) carry money limits in USD per action and per day: above them an order or tender is not executed but returned as `pending_approval` until a person confirms it. " +
        "Agents never pay or sign contracts. Every call made with an agent key is in the company's agent journal.",
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    components: {
      securitySchemes: { apiKey: { type: "http", scheme: "bearer", description: "Company API key (ymy_…). Scopes: read, write, order." } },
      schemas: {
        Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
        PriceTier: { type: "object", properties: { minQty: { type: "number" }, price: { type: "number" }, incoterm: { type: "string" } } },
        Product: {
          type: "object",
          properties: {
            id: { type: "string" }, sku: { type: ["string", "null"] }, slug: { type: "string" },
            name: { type: "object", additionalProperties: { type: "string" }, description: "By language, e.g. { en, ru, zh }" },
            category: { type: "string" }, brand: { type: ["string", "null"] }, origin: { type: "string", description: "ISO country" },
            unit: { type: "string" }, currency: { type: "string" }, moq: { type: "number" }, leadTimeDays: { type: ["integer", "null"] },
            incoterms: { type: "array", items: { type: "string" } }, priceTiers: { type: "array", items: ref("PriceTier") },
            stock: { type: ["number", "null"] }, stockUpdatedAt: { type: ["string", "null"], format: "date-time" }, hsCode: { type: ["string", "null"] }, capacityMonth: { type: ["number", "null"], description: "Units per month" }, capacityMaxMonth: { type: ["number", "null"], description: "Units per month after scaling up" }, capacityRampDays: { type: ["integer", "null"] }, published: { type: "boolean" },
          },
        },
        ProductInput: {
          type: "object",
          required: ["sku", "name", "category", "origin", "unit", "currency", "moq", "incoterms", "priceTiers"],
          properties: {
            sku: { type: "string" }, name: { oneOf: [{ type: "string" }, { type: "object", additionalProperties: { type: "string" } }] },
            description: { oneOf: [{ type: "string" }, { type: "object", additionalProperties: { type: "string" } }] },
            category: { type: "string", description: "Slug from /catalog/categories" }, brand: { type: "string" }, origin: { type: "string" },
            unit: { type: "string" }, currency: { type: "string" }, moq: { type: "number" }, leadTimeDays: { type: "integer" },
            incoterms: { type: "array", items: { type: "string", enum: ["EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"] } },
            priceTiers: { type: "array", items: { type: "object", properties: { minQty: { type: "number" }, price: { type: "number" } } } },
            attributes: { type: "array", items: { type: "object", properties: { key: { type: "string" }, value: { type: "string" } } } },
            certificates: { type: "array", items: { type: "string" } }, stock: { type: "number" }, hsCode: { type: "string", description: "HS code, 4–10 digits" }, capacityMonth: { type: "number" }, capacityMaxMonth: { type: "number" }, capacityRampDays: { type: "integer" }, published: { type: "boolean" },
          },
        },
        StockRow: {
          type: "object",
          required: ["sku"],
          properties: {
            sku: { type: "string" }, stock: { type: "number" }, price: { type: "number", description: "New base price (first tier)" }, currency: { type: "string" },
            name: { type: "string", description: "With category, origin and price: creates a missing product" }, category: { type: "string" }, origin: { type: "string" }, unit: { type: "string" }, moq: { type: "number" },
          },
        },
        ImportResult: { type: "object", properties: { importId: { type: "string" }, total: { type: "integer" }, updated: { type: "integer" }, created: { type: "integer" }, errors: { type: "array", items: { type: "object" } } } },
        Rfq: {
          type: "object",
          properties: {
            id: { type: "string" }, title: { type: "string" }, description: { type: ["string", "null"] }, category: { type: ["string", "null"] }, quantity: { type: "number" }, unit: { type: "string" },
            destination: { type: "string" }, destCountry: { type: "string" }, targetPrice: { type: ["number", "null"] }, currency: { type: "string" },
            format: { type: "string", enum: ["SEALED", "OPEN_AUCTION", "RFQ"] }, incoterms: { type: "array", items: { type: "string" } }, status: { type: "string" }, closesAt: { type: "string", format: "date-time" }, verifiedOnly: { type: "boolean" },
          },
        },
        RfqInput: {
          type: "object",
          required: ["title", "quantity", "unit", "destination", "destCountry", "currency"],
          properties: {
            title: { type: "string" }, description: { type: "string" }, category: { type: "string" }, quantity: { type: "number" }, unit: { type: "string" }, destination: { type: "string" }, destCountry: { type: "string" },
            targetPrice: { type: "number" }, currency: { type: "string" }, format: { type: "string", default: "SEALED" }, incoterms: { type: "array", items: { type: "string" } }, closesInDays: { type: "integer", default: 14 }, verifiedOnly: { type: "boolean", default: true },
          },
        },
        DeliveryOption: { type: "object", properties: { mode: { type: "string", enum: ["SEA", "RAIL", "AIR", "ROAD", "MULTIMODAL"] }, price: { type: "number", description: "Per unit" }, days: { type: "integer" }, via: { type: "string" } } },
        Bid: {
          type: "object",
          properties: {
            id: { type: "string" }, supplier: { type: "object" }, unitPrice: { type: "number" }, currency: { type: "string" }, incoterm: { type: "string" }, leadTimeDays: { type: "integer" },
            paymentTerms: { type: "string" }, originCountry: { type: ["string", "null"] }, deliveryOptions: { type: "array", items: ref("DeliveryOption") }, status: { type: "string" }, landedPerUnit: { type: "number" },
          },
        },
        BidInput: {
          type: "object",
          required: ["unitPrice", "currency", "incoterm", "leadTimeDays", "paymentTerms", "originCountry"],
          properties: {
            unitPrice: { type: "number" }, currency: { type: "string" }, incoterm: { type: "string" }, leadTimeDays: { type: "integer" }, paymentTerms: { type: "string" }, originCountry: { type: "string" }, note: { type: "string" },
            deliveryOptions: { type: "array", items: ref("DeliveryOption") },
          },
        },
        Payment: { type: "object", properties: { id: { type: "string" }, amount: { type: "number" }, currency: { type: "string" }, provider: { type: "string" }, status: { type: "string", enum: ["PENDING", "HELD", "CONFIRMED", "RELEASED", "REFUNDED", "FAILED"] } } },
        Deal: {
          type: "object",
          properties: {
            id: { type: "string" }, rfqId: { type: ["string", "null"] }, status: { type: "string" }, buyer: { type: "object" }, seller: { type: "object" }, incoterm: { type: ["string", "null"] }, currency: { type: "string" },
            goodsTotal: { type: "number" }, freight: { type: ["number", "null"] }, duties: { type: ["number", "null"] }, payments: { type: "array", items: ref("Payment") },
          },
        },
        TrackingInput: {
          type: "object",
          required: ["status"],
          properties: {
            status: { type: "string", enum: ["booked", "picked_up", "departed", "in_transit", "transshipment", "customs", "arrived", "delivered", "delayed"] },
            location: { type: "string" }, container: { type: "string" }, eta: { type: "string", format: "date" }, note: { type: "string" },
          },
        },
        Offer: {
          type: "object",
          properties: {
            id: { type: "string" }, carrier: { type: "object" }, mode: { type: "string" }, origin: { type: "string" }, originCountry: { type: "string" }, destination: { type: "string" }, destCountry: { type: "string" }, via: { type: "array", items: { type: "string" } },
            departsAt: { type: ["string", "null"] }, transitDays: { type: "integer" }, capacity: { type: "number" }, capacityUnit: { type: "string" }, price: { type: "number" }, currency: { type: "string" }, hot: { type: "boolean" }, auctionEndsAt: { type: ["string", "null"] }, active: { type: "boolean" },
          },
        },
        OfferInput: {
          type: "object",
          required: ["mode", "origin", "originCountry", "destination", "destCountry", "transitDays", "capacity", "capacityUnit", "price", "currency"],
          properties: {
            mode: { type: "string" }, origin: { type: "string" }, originCountry: { type: "string" }, destination: { type: "string" }, destCountry: { type: "string" }, via: { type: "array", items: { type: "string" } }, departsAt: { type: "string", format: "date" },
            transitDays: { type: "integer" }, capacity: { type: "number" }, capacityUnit: { type: "string", enum: ["TEU", "FEU", "t", "m3", "pallet", "kg", "wagon", "truck"] }, price: { type: "number" }, currency: { type: "string" }, hot: { type: "boolean" }, auctionDays: { type: "integer" },
          },
        },
        WebhookEvent: {
          type: "object",
          description: "Body of an outgoing webhook POST. Headers: x-ymy-event, x-ymy-delivery, x-ymy-signature.",
          properties: { id: { type: "string" }, event: { type: "string", enum: [...WEBHOOK_EVENTS] }, companyId: { type: "string" }, createdAt: { type: "string", format: "date-time" }, data: { type: "object" } },
        },
      },
    },
    security: read,
    paths: {
      "/me": { get: { summary: "Who am I: company of the key and its scopes", security: read, responses: { "200": ok({ type: "object" }), ...errors } } },
      "/catalog": { get: { summary: "Search the public catalog", security: read, parameters: [q("q", "Text"), q("category", "Category slug"), q("origin", "ISO country"), ...paging], responses: { "200": ok(list("Product")), ...errors } } },
      "/catalog/categories": { get: { summary: "Category slugs", security: read, responses: { "200": ok({ type: "object" }) } } },
      "/products": {
        get: { summary: "Your products", security: read, parameters: paging, responses: { "200": ok(list("Product")), ...errors } },
        post: { summary: "Create or replace a product by SKU (upsert)", security: write, requestBody: { required: true, content: json(ref("ProductInput")) }, responses: { "200": ok(one("Product"), "Updated"), "201": ok(one("Product"), "Created"), ...errors } },
      },
      "/products/{id}": {
        get: { summary: "One of your products, by id or SKU", security: read, parameters: [idParam], responses: { "200": ok(one("Product")), ...errors } },
        delete: { summary: "Unpublish and delete one of your products", security: write, parameters: [idParam], responses: { "200": ok({ type: "object" }), ...errors } },
      },
      "/stock": {
        post: {
          summary: "Batch update stock and prices by SKU (up to 5000 rows)",
          description: "Typical use: a scheduled job in your ERP/WMS every 5–15 minutes.",
          security: write,
          requestBody: { required: true, content: json({ type: "object", properties: { items: { type: "array", items: ref("StockRow") } } }) },
          responses: { "200": ok({ type: "object", properties: { data: ref("ImportResult") } }), ...errors },
        },
      },
      "/imports": {
        get: { summary: "Import log", security: read, parameters: paging, responses: { "200": ok({ type: "object" }) } },
        post: {
          summary: "Import a CSV or YML (Yandex Market XML) feed",
          description: "Send the file as text/csv or application/xml, or JSON { url, format } for the portal to download it.",
          security: write,
          requestBody: { required: true, content: { "text/csv": { schema: { type: "string" } }, "application/xml": { schema: { type: "string" } }, ...json({ type: "object", properties: { url: { type: "string" }, format: { type: "string", enum: ["csv", "yml"] } } }) } },
          responses: { "201": ok({ type: "object", properties: { data: ref("ImportResult") } }), ...errors },
        },
      },
      "/rfqs": {
        get: { summary: "Open tenders you can bid on, or ?mine=1 for your own", security: read, parameters: [q("mine", "1 = your tenders"), q("category", "Slug"), q("destCountry", "ISO country"), ...paging], responses: { "200": ok(list("Rfq")), ...errors } },
        post: { summary: "Post a tender (request for quotes / reverse auction). Agent keys: within money limits, else pending_approval", security: order, requestBody: { required: true, content: json(ref("RfqInput")) }, responses: { "201": ok(one("Rfq")), ...errors } },
      },
      "/rfqs/{id}": { get: { summary: "Tender with bids (all for the buyer, own for a supplier), sorted by landed cost", security: read, parameters: [idParam], responses: { "200": ok(one("Rfq")), ...errors } } },
      "/rfqs/{id}/bids": {
        post: { summary: "Send or update your bid (not with AI agent keys: bids are binding)", security: order, parameters: [idParam], requestBody: { required: true, content: json(ref("BidInput")) }, responses: { "201": ok(one("Bid")), "409": { description: "Tender closed, own tender or auction step not met" }, ...errors } },
      },
      "/deals": { get: { summary: "Your deals", security: read, parameters: [q("status", "Deal stage"), ...paging], responses: { "200": ok(list("Deal")), ...errors } } },
      "/deals/{id}": { get: { summary: "Deal with payments, timeline and bookings", security: read, parameters: [idParam], responses: { "200": ok(one("Deal")), ...errors } } },
      "/deals/{id}/tracking": {
        post: { summary: "Report cargo status (buyer, seller or the carrier with a confirmed booking)", security: write, parameters: [idParam], requestBody: { required: true, content: json(ref("TrackingInput")) }, responses: { "201": ok({ type: "object" }), ...errors } },
      },
      "/logistics/offers": {
        get: { summary: "Routes and free space; ?mine=1 for your own", security: read, parameters: [q("mode", "SEA, RAIL, AIR, ROAD, MULTIMODAL"), q("from", "ISO country"), q("to", "ISO country"), q("hot", "1 = hot trips"), q("mine", "1"), ...paging], responses: { "200": ok(list("Offer")), ...errors } },
        post: { summary: "Publish a route with free capacity", security: write, requestBody: { required: true, content: json(ref("OfferInput")) }, responses: { "201": ok(one("Offer")), ...errors } },
      },
      "/test-rates": { get: { summary: "Test rate card (RUB): base rates, market scenario, rates in effect. Test data, no key", security: [], responses: { "200": ok({ type: "object" }) } } },
      "/test-rates/quote": {
        get: {
          summary: "Test rate API: price of a leg between two cities for each mode (by weight, volume or container, with transshipment). No key",
          security: [],
          parameters: [q("from", "City id, e.g. moscow"), q("to", "City id, e.g. kazan"), q("weight_t", "Tonnes"), q("volume_m3", "Cubic metres"), q("mode", "ROAD, RAIL, SEA, AIR")],
          responses: { "200": ok({ type: "object" }), "400": { description: "Invalid parameters" } },
        },
      },
    },
    webhooks: Object.fromEntries(
      WEBHOOK_EVENTS.map((e) => [e, { post: { summary: e, requestBody: { content: json(ref("WebhookEvent")) }, responses: { "200": { description: "Any 2xx confirms delivery" } } } }]),
    ),
  };
}
