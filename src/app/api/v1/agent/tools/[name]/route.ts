import { ApiError, handle, optionalCaller, readJson } from "@/lib/api/auth";
import { ToolError, withRequestId } from "@/lib/agent/actions";
import { callTool } from "@/lib/agent/tools";

/** REST twin of the MCP tools: POST /api/v1/agent/tools/{name} with the tool's arguments as JSON. */
export const POST = handle(async (request: Request, { params }: RouteContext<"/api/v1/agent/tools/[name]">) => {
  const { name } = await params;
  const caller = await optionalCaller(request);
  const args = withRequestId(request, await readJson(request));
  try {
    const data = await callTool(name, args, { caller, via: "api", client: request.headers.get("user-agent") });
    return Response.json({ data }, { headers: { "access-control-allow-origin": "*" } });
  } catch (e) {
    if (e instanceof ToolError) {
      const status = e.code === "unknown_tool" || e.code === "not_found" ? 404 : e.code === "api_key_required" ? 401 : e.code === "insufficient_scope" ? 403 : ["in_progress", "already_decided", "request_id_reused"].includes(e.code) ? 409 : 422;
      throw new ApiError(status, e.code, e.message);
    }
    throw e;
  }
});
