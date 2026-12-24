import { inputSchema, TOOLS } from "@/lib/agent/tools";

/** The agent tools with their JSON Schemas (same list as MCP tools/list). Public. */
export function GET() {
  return Response.json(
    { data: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, access: t.access, annotations: t.annotations, inputSchema: inputSchema(t), endpoint: `/api/v1/agent/tools/${t.name}` })) },
    { headers: { "access-control-allow-origin": "*" } },
  );
}
