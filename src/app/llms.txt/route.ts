import { connection } from "next/server";
import { llmsTxt } from "@/lib/agent/markdown";

/** llms.txt (llmstxt.org): what the portal is and where AI should look. */
export async function GET() {
  await connection();
  return new Response(await llmsTxt(), { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } });
}
