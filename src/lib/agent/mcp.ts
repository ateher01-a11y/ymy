import "server-only";
/**
 * MCP server of the portal over Streamable HTTP (POST /api/mcp), stateless: no sessions, plain JSON answers.
 * Speaks the 2025-03-26 … 2025-11-25 handshake (initialize) that today's clients use, and the 2026-07-28
 * stateless style (server/discover, version in _meta, resultType) for newer ones.
 */
import { siteBase } from "@/lib/agent/offers";
import { ToolError, type AgentContext } from "@/lib/agent/actions";
import { callTool, inputSchema, TOOLS } from "@/lib/agent/tools";

export const MCP_VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"];
const LEGACY_DEFAULT = "2025-11-25";
const SERVER = { name: "ymy-marketplace", title: "YMY B2B marketplace", version: "1.0.0" };
const CAPABILITIES = { tools: { listChanged: false }, resources: { listChanged: false }, prompts: { listChanged: false } };

export const INSTRUCTIONS =
  "YMY is a global B2B wholesale marketplace (industry, trade, logistics). Use find_best_offers with the buyer's words to get offers ranked by full delivered price " +
  "(goods + freight + duties + trade costs) to the buyer's city; search_products / get_product for details; list_cities for delivery city ids. " +
  "Ordering tools (create_rfq, place_order) need the company's API key with the order permission; above the key's money limits they wait for a person's approval. " +
  "Payment and contract signing are always done by a person. Quote prices with their currency and say they are estimates.";

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const ok = (id: Rpc["id"], result: Record<string, unknown>) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Rpc["id"], code: number, message: string, data?: unknown) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });

const RESOURCES = () => [
  { uri: `${siteBase()}/llms.txt`, name: "llms.txt", title: "Portal guide for AI", mimeType: "text/markdown" },
  { uri: `${siteBase()}/api/v1/openapi.json`, name: "openapi", title: "REST API (OpenAPI 3.1)", mimeType: "application/json" },
];

const PROMPTS = [
  {
    name: "procure",
    title: "Procure goods",
    description: "Find, compare and request offers for a purchase",
    arguments: [{ name: "request", description: "What, how much, where and by when", required: true }],
  },
];

async function one(msg: Rpc, ctx: AgentContext): Promise<object | null> {
  const id = msg.id;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(id, -32600, "Invalid Request");
  if (id === undefined) return null; // a notification (e.g. notifications/initialized): nothing to answer
  const meta = (msg.params?._meta ?? {}) as Record<string, unknown>;
  const stateless = typeof meta["io.modelcontextprotocol/protocolVersion"] === "string";
  const withMeta = (r: Record<string, unknown>) => (stateless ? { ...r, resultType: "complete", _meta: { "io.modelcontextprotocol/serverInfo": SERVER } } : r);
  const cache = (r: Record<string, unknown>) => (stateless ? { ...r, ttlMs: 3_600_000, cacheScope: "public" } : r);
  if (stateless && !MCP_VERSIONS.includes(String(meta["io.modelcontextprotocol/protocolVersion"]))) return fail(id, -32022, "Unsupported protocol version", { supported: MCP_VERSIONS });

  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      const version = MCP_VERSIONS.includes(asked) ? asked : LEGACY_DEFAULT;
      return ok(id, { protocolVersion: version, capabilities: CAPABILITIES, serverInfo: SERVER, instructions: INSTRUCTIONS });
    }
    case "server/discover":
      return ok(id, withMeta({ supportedVersions: MCP_VERSIONS, capabilities: CAPABILITIES, serverInfo: SERVER, instructions: INSTRUCTIONS }));
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, withMeta(cache({
        tools: TOOLS.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.access === "public" ? t.description : `${t.description} Needs the company's API key.`,
          inputSchema: inputSchema(t),
          annotations: { title: t.title, ...t.annotations },
        })),
      })));
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      try {
        const result = await callTool(name, msg.params?.arguments ?? {}, ctx);
        const text = JSON.stringify(result, null, 1);
        return ok(id, withMeta({ content: [{ type: "text", text }], structuredContent: Array.isArray(result) ? { items: result } : (result as object), isError: false }));
      } catch (e) {
        if (e instanceof ToolError) {
          if (e.code === "unknown_tool") return fail(id, -32602, e.message);
          return ok(id, withMeta({ content: [{ type: "text", text: `${e.code}: ${e.message}` }], isError: true }));
        }
        console.error("mcp tool error", name, e);
        return ok(id, withMeta({ content: [{ type: "text", text: "internal_error: the tool failed, try again later" }], isError: true }));
      }
    }
    case "resources/list":
      return ok(id, withMeta(cache({ resources: RESOURCES() })));
    case "resources/templates/list":
      return ok(id, withMeta(cache({ resourceTemplates: [{ uriTemplate: `${siteBase()}/md/products/{slug}`, name: "product", title: "Product card in Markdown", mimeType: "text/markdown" }] })));
    case "resources/read": {
      const uri = String(msg.params?.uri ?? "");
      let own = false;
      try { own = new URL(uri).origin === new URL(siteBase()).origin; } catch {}
      if (!own) return fail(id, -32602, "Resource not found");
      const res = await fetch(uri).catch(() => null);
      if (!res?.ok) return fail(id, -32602, "Resource not found");
      return ok(id, withMeta(cache({ contents: [{ uri, mimeType: res.headers.get("content-type")?.split(";")[0] ?? "text/plain", text: await res.text() }] })));
    }
    case "prompts/list":
      return ok(id, withMeta(cache({ prompts: PROMPTS })));
    case "prompts/get": {
      if (msg.params?.name !== "procure") return fail(id, -32602, "Unknown prompt");
      const req = String((msg.params?.arguments as Record<string, unknown> | undefined)?.request ?? "");
      return ok(id, withMeta({
        description: "Procurement on YMY",
        messages: [{ role: "user", content: { type: "text", text: `Find the best delivered offers on YMY for: ${req}. Call find_best_offers, compare the top offers by delivered total, ready-by date, supplier verification and rating, then propose: order the best one (place_order) or post a tender (create_rfq). Ask me before ordering.` } }],
      }));
    }
    default:
      return fail(id, -32601, `Method not found: ${msg.method}`);
  }
}

/** Handles one JSON-RPC message or a batch. Returns null when nothing needs an answer (notifications only). */
export async function handleMcp(body: unknown, ctx: AgentContext) {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => one(m as Rpc, ctx)))).filter(Boolean);
    return out.length ? out : null;
  }
  if (!body || typeof body !== "object") return fail(null, -32700, "Parse error");
  return one(body as Rpc, ctx);
}
