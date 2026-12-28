import { connection } from "next/server";
import { DEMO_MODE_DEFAULT, db } from "@/lib/db";
import { getSetting } from "@/lib/settings";

/** Is the site alive, which version is it, and is anything of the demo switched on. No private data. */
export async function GET() {
  await connection();
  const head = { "cache-control": "no-store" };
  try {
    await db.$queryRaw`SELECT 1`;
    const demo = ((await getSetting("demoMode")) || process.env.DEMO_MODE || DEMO_MODE_DEFAULT) !== "hide";
    return Response.json({ ok: true, version: process.env.BUILD_SHA || null, demoData: demo, testPayments: process.env.PAYMENTS_SANDBOX === "1" }, { headers: head });
  } catch {
    return Response.json({ ok: false, version: process.env.BUILD_SHA || null }, { status: 503, headers: head });
  }
}
