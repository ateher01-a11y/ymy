import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { unstable_rethrow } from "next/navigation";
import { db } from "@/lib/db";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** New key: returned once in full; only its hash is stored. */
export function newApiKey() {
  const key = `ymy_${randomBytes(24).toString("base64url")}`;
  return { key, prefix: key.slice(0, 12), keyHash: sha256(key) };
}

export type Scope = "read" | "write" | "order";
export type ApiCaller = { companyId: string; keyId: string; scopes: string[]; agent: boolean; maxOrderUsd: number | null; dailyUsd: number | null };

/** "order" (place orders and tenders) is also granted by the older "write" scope, so existing keys keep working. */
export const hasScope = (scopes: string[], scope: Scope) => scopes.includes(scope) || (scope === "order" && scopes.includes("write"));

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

/** Reads "Authorization: Bearer ymy_…", checks the key and scope, notes when it was last used. */
export async function authenticate(request: Request, scope: Scope): Promise<ApiCaller> {
  const caller = await optionalCaller(request);
  if (!caller) throw new ApiError(401, "missing_api_key", "Send Authorization: Bearer <api key>");
  if (!hasScope(caller.scopes, scope)) throw new ApiError(403, "insufficient_scope", `This key has no "${scope}" scope`);
  return caller;
}

/** The key's company when a key is sent (public endpoints work without one); throws on a bad key. */
export async function optionalCaller(request: Request): Promise<ApiCaller | null> {
  const header = request.headers.get("authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : request.headers.get("x-api-key")?.trim() ?? "";
  if (!key) return null;
  const row = await db.apiKey.findUnique({ where: { keyHash: sha256(key) }, include: { company: true } });
  if (!row || row.revokedAt || row.company.blocked) throw new ApiError(401, "invalid_api_key");
  await db.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
  return {
    companyId: row.companyId, keyId: row.id, scopes: row.scopes, agent: row.agent,
    maxOrderUsd: row.maxOrderUsd == null ? null : Number(row.maxOrderUsd), dailyUsd: row.dailyUsd == null ? null : Number(row.dailyUsd),
  };
}

/** Wraps a route handler: JSON errors with a stable shape { error: { code, message } }. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      // Let Next.js control-flow errors (prerender bail-out, redirects) pass through.
      unstable_rethrow(e);
      if (e instanceof ApiError) return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status });
      console.error("api error", e);
      return Response.json({ error: { code: "internal_error", message: "Unexpected error" } }, { status: 500 });
    }
  };
}

export async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "invalid_json");
  }
}

/** zod issues → 422 with field paths. */
export function invalid(issues: { path: PropertyKey[]; message: string }[]): never {
  throw new ApiError(422, "validation_failed", issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
}

export function page(url: URL) {
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 50) || 50, 1), 200);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? 0) || 0, 0);
  return { take: limit, skip: offset, limit, offset };
}
