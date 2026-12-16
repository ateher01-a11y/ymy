import "server-only";
import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { db } from "@/lib/db";

export const WEBHOOK_EVENTS = [
  "bid.received", // buyer: a supplier sent or updated an offer
  "bid.awarded", // supplier: your offer won
  "deal.status_changed", // both sides
  "payment.updated", // both sides
  "booking.requested", // carrier
  "booking.updated", // shipper: confirmed or declined
  "tracking.updated", // both sides of the deal
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

const allowPrivate = () => process.env.WEBHOOKS_ALLOW_PRIVATE === "1" || process.env.NODE_ENV !== "production";

function privateAddress(ip: string) {
  if (ip === "::1" || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80")) return true;
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  const [a, b] = v4.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** Webhook targets must be public http(s) URLs: no calls into our own network. */
export async function safeOutboundUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (!["https:", "http:"].includes(url.protocol)) return false;
  if (allowPrivate()) return true;
  if (url.protocol !== "https:") return false;
  try {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !privateAddress(a.address));
  } catch {
    return false;
  }
}

export function sign(secret: string, body: string) {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

async function deliver(deliveryId: string, url: string, secret: string, event: string, body: string) {
  let code: number | null = null;
  let ok = false;
  try {
    if (await safeOutboundUrl(url)) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-ymy-event": event, "x-ymy-signature": sign(secret, body), "x-ymy-delivery": deliveryId },
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      code = res.status;
      ok = res.ok;
    }
  } catch {
    ok = false;
  }
  await db.webhookDelivery.update({ where: { id: deliveryId }, data: { status: ok ? "sent" : "failed", responseCode: code, attempts: { increment: 1 } } });
}

/** Sends an event to every active endpoint of these companies that subscribed to it. */
export async function emit(companyIds: string[], event: WebhookEvent, data: Record<string, unknown>) {
  try {
    const endpoints = await db.webhookEndpoint.findMany({ where: { companyId: { in: companyIds }, active: true, events: { has: event } } });
    await Promise.all(
      endpoints.map(async (ep) => {
        const payload = { event, companyId: ep.companyId, createdAt: new Date().toISOString(), data };
        const d = await db.webhookDelivery.create({ data: { endpointId: ep.id, event, payload: payload as object } });
        await deliver(d.id, ep.url, ep.secret, event, JSON.stringify({ id: d.id, ...payload }));
      }),
    );
  } catch (e) {
    console.error("webhook emit failed", e);
  }
}

/** Both sides of a deal hear about a new stage. */
export async function dealStatusEvent(deal: { id: string; buyerId: string; sellerId: string }, status: string) {
  await emit([deal.buyerId, deal.sellerId], "deal.status_changed", { dealId: deal.id, status });
}

/** Both sides hear about a payment's new status. */
export async function paymentEvent(paymentId: string) {
  const p = await db.payment.findUnique({ where: { id: paymentId }, include: { deal: true } });
  if (!p) return;
  await emit([p.deal.buyerId, p.deal.sellerId], "payment.updated", {
    dealId: p.dealId,
    paymentId: p.id,
    amount: Number(p.amount),
    currency: p.currency,
    provider: p.provider,
    status: p.status,
  });
}

/** A "ping" to one endpoint, so a company can check its receiver and signature check. */
export async function sendPing(ep: { id: string; url: string; secret: string; companyId: string }) {
  const payload = { event: "ping", companyId: ep.companyId, createdAt: new Date().toISOString(), data: { test: true } };
  const d = await db.webhookDelivery.create({ data: { endpointId: ep.id, event: "ping", payload } });
  await deliver(d.id, ep.url, ep.secret, "ping", JSON.stringify({ id: d.id, ...payload }));
}
