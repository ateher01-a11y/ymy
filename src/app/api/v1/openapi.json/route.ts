import { openapi } from "@/lib/api/openapi";

/** Machine-readable API description (OpenAPI 3.1), public. */
export async function GET(request: Request) {
  const base = process.env.PUBLIC_URL ?? new URL(request.url).origin;
  return Response.json(openapi(base), { headers: { "access-control-allow-origin": "*" } });
}
