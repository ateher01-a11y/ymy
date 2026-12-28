import { connection } from "next/server";
import { indexNowKey } from "@/lib/indexnow";

/** IndexNow key file (keyLocation in pings). */
export async function GET() {
  await connection();
  const key = indexNowKey();
  return key ? new Response(key, { headers: { "content-type": "text/plain; charset=utf-8" } }) : new Response("Not found", { status: 404 });
}
