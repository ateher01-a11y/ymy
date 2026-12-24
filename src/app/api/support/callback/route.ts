import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { hasLocale } from "@/lib/i18n";
import { clientIp, tooMany } from "@/lib/throttle";
import { notifyInquiry } from "@/lib/support";

/** "Leave a request / call me back" from the chat widget: name + phone or e-mail + what is needed. */
const schema = z.object({
  name: z.string().trim().min(2).max(120),
  contact: z.string().trim().min(5).max(200),
  message: z.string().trim().max(2000).optional(),
  lang: z.string(),
  website: z.string().optional(), // honeypot
});

export async function POST(req: Request) {
  const d = schema.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (d.data.website) return NextResponse.json({ ok: true });
  if (await tooMany([{ key: ["callback", clientIp(req.headers) ?? "?"], max: 8, minutes: 60 }])) return NextResponse.json({ error: "rate" }, { status: 429 });
  const lang = hasLocale(d.data.lang) ? d.data.lang : "en";
  const contact = d.data.contact;
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
  if (!isEmail && contact.replace(/\D/g, "").length < 5 && !/^@\w{4,}/.test(contact)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const chatId = (await cookies()).get("ymy_support")?.value;
  const chat = chatId && /^[a-z0-9]{20,40}$/i.test(chatId) ? await db.supportChat.findUnique({ where: { id: chatId } }) : null;
  const lead = await db.inquiry.create({
    data: { kind: "CALLBACK", name: d.data.name, email: isEmail ? contact : null, phone: isEmail ? null : contact, message: d.data.message || null, lang, chatId: chat?.id ?? null },
  });
  if (chat) await db.supportChat.update({ where: { id: chat.id }, data: { name: d.data.name, contact } });
  await notifyInquiry(lead);
  return NextResponse.json({ ok: true });
}
