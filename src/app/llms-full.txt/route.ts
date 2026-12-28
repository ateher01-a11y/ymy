import { connection } from "next/server";
import { llmsFull } from "@/lib/agent/markdown";

/** llms.txt plus a digest of the whole catalog: every product with price, minimum order, origin and supplier. */
export async function GET() {
  await connection();
  return new Response(await llmsFull(), { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } });
}
