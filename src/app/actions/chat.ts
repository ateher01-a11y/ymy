"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { CONTEXT_TYPES, findOrCreateConversation, guessLang, translate } from "@/lib/chat";
import { db } from "@/lib/db";
import { emit } from "@/lib/webhooks";

const langOf = (fd: FormData) => String(fd.get("lang") ?? "en").slice(0, 5);

async function me(lang: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const company = user.memberships[0]?.company;
  if (!company) redirect(`/${lang}/register`);
  return { user, company };
}

/** "Write to the supplier / carrier / buyer": opens (or reuses) the thread and posts the first message. */
export async function startChat(fd: FormData) {
  const lang = langOf(fd);
  const { user, company } = await me(lang);
  const to = String(fd.get("to") ?? "");
  const body = String(fd.get("body") ?? "").trim().slice(0, 4000);
  const type = String(fd.get("contextType") ?? "");
  const contextType = (CONTEXT_TYPES as readonly string[]).includes(type) ? type : null;
  const contextId = contextType ? String(fd.get("contextId") ?? "") || null : null;
  const target = await db.company.findUnique({ where: { id: to } });
  if (!target || target.id === company.id || target.blocked) redirect(`/${lang}/messages`);
  const conv = await findOrCreateConversation({ from: company.id, to: target.id, subject: String(fd.get("subject") ?? target.name), contextType, contextId });
  if (body) {
    await db.chatMessage.create({ data: { conversationId: conv.id, userId: user.id, companyId: company.id, body, lang: guessLang(body) } });
    await db.conversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });
    await db.conversationMember.update({ where: { conversationId_companyId: { conversationId: conv.id, companyId: company.id } }, data: { lastReadAt: new Date() } });
    await emit([target.id], "message.received", { conversationId: conv.id, from: company.name });
  }
  redirect(`/${lang}/messages/${conv.id}`);
}

export async function sendChat(fd: FormData) {
  const lang = langOf(fd);
  const { user, company } = await me(lang);
  const id = String(fd.get("conversationId") ?? "");
  const body = String(fd.get("body") ?? "").trim().slice(0, 4000);
  const conv = await db.conversation.findUnique({ where: { id }, include: { members: true } });
  if (!conv || !conv.members.some((m) => m.companyId === company.id)) redirect(`/${lang}/messages`);
  if (body) {
    await db.chatMessage.create({ data: { conversationId: id, userId: user.id, companyId: company.id, body, lang: guessLang(body) } });
    await db.conversation.update({ where: { id }, data: { updatedAt: new Date() } });
    await db.conversationMember.update({ where: { conversationId_companyId: { conversationId: id, companyId: company.id } }, data: { lastReadAt: new Date() } });
    await emit(conv.members.filter((m) => m.companyId !== company.id).map((m) => m.companyId), "message.received", { conversationId: id, from: company.name });
  }
  revalidatePath(`/${lang}/messages/${id}`);
}

/** Translates one message into the reader's language and keeps the result on the message. */
export async function translateMessage(fd: FormData) {
  const lang = langOf(fd);
  const { company } = await me(lang);
  const m = await db.chatMessage.findUnique({ where: { id: String(fd.get("messageId") ?? "") }, include: { conversation: { include: { members: true } } } });
  if (!m || !m.conversation.members.some((x) => x.companyId === company.id)) return;
  const have = (m.translations ?? {}) as Record<string, string>;
  if (!have[lang]) {
    const out = await translate(m.body, lang);
    if (out) await db.chatMessage.update({ where: { id: m.id }, data: { translations: { ...have, [lang]: out } } });
  }
  revalidatePath(`/${lang}/messages/${m.conversationId}`);
}
