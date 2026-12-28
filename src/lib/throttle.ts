import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";

/**
 * Attempts allowed per key in a time window, counted in the database so every process sees the same number.
 * The attempt is written first and counted after, so parallel attempts cannot slip under the limit together.
 */
const keyOf = (parts: string[]) => createHash("sha256").update(parts.join("|").toLowerCase()).digest("hex").slice(0, 40);

export type Limit = { key: string[]; max: number; minutes: number };

/** Records one attempt under every limit; true when any of them is used up. */
export async function tooMany(limits: Limit[]): Promise<boolean> {
  let blocked = false;
  for (const l of limits) {
    const key = keyOf(l.key);
    await db.rateHit.create({ data: { key } });
    const n = await db.rateHit.count({ where: { key, createdAt: { gt: new Date(Date.now() - l.minutes * 60_000) } } });
    if (n > l.max) blocked = true;
  }
  // Now and then old rows are dropped; nothing needs them after a day.
  if (Math.random() < 0.02) await db.rateHit.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } });
  return blocked;
}

/** After a success the earlier attempts under this key no longer count. */
export async function forgive(key: string[]) {
  await db.rateHit.deleteMany({ where: { key: keyOf(key) } });
}

/**
 * The visitor's address as our own proxy saw it. nginx (deploy/nginx-ymy.conf) and Vercel set x-real-ip themselves;
 * the first entry of x-forwarded-for is whatever the visitor sent, so only the last one is used.
 */
export function clientIp(h: { get(name: string): string | null }): string | null {
  return h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",").pop()?.trim() || null;
}
