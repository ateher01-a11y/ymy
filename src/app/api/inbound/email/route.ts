import { accountForEmail, bareAddress, incoming, senderIsMember, stripQuoted, verifySvix } from "@/lib/manager";
import { telegram } from "@/lib/support";

/**
 * Replies of companies to the AI manager's letters (reply-to MANAGER_INBOX).
 * - Resend Receiving: webhook "email.received" (signed with RESEND_WEBHOOK_SECRET), the body is fetched by id.
 * - Any other provider: POST JSON { from, to, subject, text, messageId, inReplyTo } with header x-inbound-secret: INBOUND_SECRET.
 */
type Mail = { from: string; to: string[]; subject: string; text: string; messageId?: string | null; inReplyTo?: string | null; authOk: boolean };

async function fromResend(id: string): Promise<Mail | null> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!r?.ok) return null;
  const e = (await r.json()) as {
    from?: string; to?: string[]; cc?: string[]; subject?: string; text?: string | null; html?: string | null; message_id?: string; headers?: Record<string, string>;
    authentication?: { spf?: { result?: string } | string; dkim?: { result?: string } | string; dmarc?: { result?: string } | string } | null;
  };
  const pass = (v: unknown) => /pass/i.test(typeof v === "string" ? v : JSON.stringify(v ?? ""));
  const h = Object.fromEntries(Object.entries(e.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const text = e.text || (e.html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  return {
    from: e.from ?? "", to: [...(e.to ?? []), ...(e.cc ?? [])], subject: e.subject ?? "", text, messageId: e.message_id ?? h["message-id"] ?? null,
    inReplyTo: h["in-reply-to"] ?? null,
    authOk: !!e.authentication && (pass(e.authentication.dkim) || pass(e.authentication.dmarc)),
  };
}

export async function POST(req: Request) {
  const raw = await req.text();
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  let mail: Mail | null = null;
  if (body.type === "email.received") {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    if (secret && !verifySvix(raw, req.headers, secret)) return Response.json({ error: "bad signature" }, { status: 401 });
    const id = (body.data as { email_id?: string } | undefined)?.email_id;
    if (!id) return Response.json({ ok: true });
    mail = await fromResend(id);
    if (!mail) return Response.json({ error: "fetch failed" }, { status: 502 });
  } else {
    const secret = process.env.INBOUND_SECRET;
    if (!secret || req.headers.get("x-inbound-secret") !== secret) return Response.json({ error: "unauthorized" }, { status: 401 });
    const s = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : "");
    mail = { from: s("from"), to: Array.isArray(body.to) ? (body.to as string[]) : [s("to")], subject: s("subject"), text: s("text"), messageId: s("messageId") || null, inReplyTo: s("inReplyTo") || null, authOk: false };
  }
  const from = bareAddress(mail.from);
  if (!from.includes("@")) return Response.json({ ok: true });
  const to = mail.to.map(bareAddress);
  const account = await accountForEmail({ from, to, inReplyTo: mail.inReplyTo });
  const text = stripQuoted(mail.text);
  if (!account) {
    await telegram(`📧 Письмо от неизвестного отправителя ${from} на ${to.join(", ")}:\n${mail.subject}\n${text.slice(0, 1200)}`);
    return Response.json({ ok: true, matched: false });
  }
  // A member's address is enough only when the provider confirmed the sender (DKIM / DMARC pass).
  const trusted = mail.authOk && (await senderIsMember(account, from));
  const r = await incoming(account.id, { channel: "email", text, subject: mail.subject, externalId: mail.messageId?.replace(/[<>]/g, "") ?? null, trusted, from });
  return Response.json({ ok: true, matched: true, ...r });
}
