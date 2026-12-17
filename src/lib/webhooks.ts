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
  "message.received", // a new message in the messenger
  "freight.tender", // carriers: a new transport competition on their lanes
  "freight.bid", // shipper: a carrier offered a price
  "freight.awarded", // carrier: your price won
  "approval.requested", // company managers: an order waits for approval
  "approval.decided", // the buyer who placed it: approved or rejected
  "alert.price", // a watched product reached the target price
  "alert.search", // new goods for a saved search
  "finance.updated", // a finance application changed status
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

/** Where in the portal an event points: the deal, the lot or the transport offer. */
function linkOf(data: Record<string, unknown>) {
  if (typeof data.link === "string") return data.link;
  if (typeof data.conversationId === "string") return `/messages/${data.conversationId}`;
  if (typeof data.tenderId === "string") return `/freight/tenders/${data.tenderId}`;
  if (typeof data.dealId === "string") return `/deals/${data.dealId}`;
  if (typeof data.rfqId === "string") return `/rfq/${data.rfqId}`;
  if (typeof data.offerId === "string") return `/logistics/${data.offerId}`;
  return null;
}

/**
 * Every event also lands in the company's notifications in the account, and goes by e-mail to its
 * members when a mail provider is configured (RESEND_API_KEY + MAIL_FROM).
 */
async function notify(companyIds: string[], event: WebhookEvent, data: Record<string, unknown>) {
  const link = linkOf(data);
  const ids = [...new Set(companyIds)];
  await db.notification.createMany({ data: ids.map((companyId) => ({ companyId, event, data: data as object, link })) });
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) return;
  const members = await db.membership.findMany({ where: { companyId: { in: ids } }, include: { user: true } });
  const base = process.env.SITE_URL ?? "";
  await Promise.all(
    members.map((m) =>
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          from,
          to: m.user.email,
          subject: `YMY: ${MAIL_SUBJECTS[event] ?? event}`,
          text: `${MAIL_SUBJECTS[event] ?? event}${data.status ? `: ${data.status}` : ""}\n${link ? base + link : ""}`,
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => null),
    ),
  );
}

const MAIL_SUBJECTS: Partial<Record<WebhookEvent, string>> = {
  "bid.received": "new offer on your lot / новое предложение по лоту",
  "bid.awarded": "your offer won / ваше предложение выиграло",
  "deal.status_changed": "deal update / изменение по сделке",
  "payment.updated": "payment update / изменение по оплате",
  "booking.requested": "new space request / новая заявка на место",
  "booking.updated": "booking update / изменение по брони",
  "tracking.updated": "shipment tracking / отслеживание груза",
  "message.received": "new message / новое сообщение",
  "freight.tender": "new transport competition / новый конкурс на перевозку",
  "freight.bid": "new transport price / новая цена перевозки",
  "freight.awarded": "your transport price won / ваша цена перевозки выиграла",
  "approval.requested": "order waits for approval / заказ ждёт согласования",
  "approval.decided": "order approval decision / решение по согласованию заказа",
  "alert.price": "price alert / цена снизилась",
  "alert.search": "new goods for your search / новые товары по поиску",
  "finance.updated": "finance application / заявка на финансирование",
};

/** Sends an event to every active endpoint of these companies that subscribed to it. */
export async function emit(companyIds: string[], event: WebhookEvent, data: Record<string, unknown>) {
  await notify(companyIds, event, data).catch((e) => console.error("notify failed", e));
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
