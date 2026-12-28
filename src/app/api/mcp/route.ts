import { ApiError, optionalCaller } from "@/lib/api/auth";
import { handleMcp } from "@/lib/agent/mcp";

/**
 * MCP endpoint for AI agents (Claude, ChatGPT, Cursor and any MCP client): https://<site>/api/mcp.
 * Without a key: search, prices, delivered cost, suppliers, tenders. With a company key
 * (Authorization: Bearer ymy_…): orders and tenders within the key's limits.
 */
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id, mcp-method, mcp-name, x-api-key",
  "access-control-expose-headers": "mcp-protocol-version",
};

export async function POST(request: Request) {
  let caller = null;
  try {
    caller = await optionalCaller(request);
  } catch (e) {
    if (e instanceof ApiError) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Invalid API key" } }, { status: 401, headers: cors });
    throw e;
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: cors });
  }
  const client = request.headers.get("user-agent");
  const out = await handleMcp(body, { caller, via: "mcp", client });
  if (out === null) return new Response(null, { status: 202, headers: cors });
  return Response.json(out, { headers: cors });
}

// Stateless server: no server-to-client stream and no sessions to close.
export function GET() {
  return new Response("This MCP server answers POST requests (Streamable HTTP, JSON responses).", { status: 405, headers: { ...cors, allow: "POST, OPTIONS" } });
}
export function DELETE() {
  return new Response(null, { status: 405, headers: { ...cors, allow: "POST, OPTIONS" } });
}
export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}
