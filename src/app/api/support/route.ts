import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { hasLocale } from "@/lib/i18n";
import { getCurrentUser } from "@/lib/auth";
import { aiOn, chatMessages, chatTooMany, getContacts, ipHashOf, telegramLink, visitorMessage, whatsappLink } from "@/lib/support";

/** Site chat widget: GET = contacts + this visitor's messages (polling), POST = a new visitor message. */
export const maxDuration = 60;

const COOKIE = "ymy_support";
const idOk = (v?: string) => !!v && /^[a-z0-9]{20,40}$/i.test(v);

async function currentChat() {
  const id = (await cookies()).get(COOKIE)?.value;
  return idOk(id) ? db.supportChat.findUnique({ where: { id } }) : null;
}

const view = (m: { id: string; role: string; text: string; createdAt: Date }) => ({ id: m.id, role: m.role, text: m.text, at: m.createdAt.toISOString() });

export async function GET(req: Request) {
  const after = new URL(req.url).searchParams.get("after") ?? undefined;
  const chat = await currentChat();
  const c = await getContacts();
  const contacts = { phone: c.phone || null, email: c.email || null, telegram: telegramLink(c.telegram) ?? null, whatsapp: whatsappLink(c.whatsapp) ?? null, hours: c.hours || null };
  const messages = chat ? (await chatMessages(chat.id, idOk(after) ? after : undefined)).map(view) : [];
  return NextResponse.json({ ai: aiOn(), contacts, messages }, { headers: { "cache-control": "no-store" } });
}

const postSchema = z.object({ text: z.string().trim().min(1).max(2000), lang: z.string(), page: z.string().max(300).optional(), after: z.string().optional() });

export async function POST(req: Request) {
  const d = postSchema.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const lang = hasLocale(d.data.lang) ? d.data.lang : "en";
  let chat = await currentChat();
  if (!chat) {
    const h = await headers();
    const ipHash = ipHashOf(h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip"));
    if (await chatTooMany(ipHash)) return NextResponse.json({ error: "rate" }, { status: 429 });
    const user = await getCurrentUser().catch(() => null);
    chat = await db.supportChat.create({ data: { lang, page: d.data.page?.slice(0, 300), ipHash, userId: user?.id, name: user?.name ?? null, contact: user?.email ?? null } });
    (await cookies()).set(COOKIE, chat.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 90 });
  } else if (chat.lang !== lang) {
    await db.supportChat.update({ where: { id: chat.id }, data: { lang } });
  }
  await visitorMessage(chat.id, d.data.text);
  const messages = (await chatMessages(chat.id, idOk(d.data.after) ? d.data.after : undefined)).map(view);
  return NextResponse.json({ messages });
}
