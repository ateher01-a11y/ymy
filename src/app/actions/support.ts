"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { hasLocale } from "@/lib/i18n";
import { setSetting } from "@/lib/settings";
import { connectTelegram, operatorReply } from "@/lib/support";

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");
const s = (fd: FormData, k: string, max = 120) => String(fd.get(k) ?? "").trim().slice(0, max);

/** Admin: contacts shown in the chat widget and on the Contacts page. */
export async function saveContacts(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const v = { phone: s(fd, "phone", 40), email: s(fd, "email"), telegram: s(fd, "telegram"), whatsapp: s(fd, "whatsapp", 40), hours: s(fd, "hours") };
  await setSetting("contacts", JSON.stringify(Object.fromEntries(Object.entries(v).filter(([, x]) => x))));
  redirect(`/${lang}/admin?tab=chats&done=1`);
}

/** Admin: a manager's answer in a visitor's chat. */
export async function replyToChat(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const id = s(fd, "id", 40);
  await operatorReply(id, String(fd.get("text") ?? ""));
  redirect(`/${lang}/admin?tab=chats&chat=${id}`);
}

export async function markChat(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const id = s(fd, "id", 40);
  await db.supportChat.update({ where: { id }, data: { done: fd.get("done") === "1" } });
  redirect(`/${lang}/admin?tab=chats`);
}

/** Admin: point the Telegram bot at this site and send a test message. */
export async function connectBot(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const r = await connectTelegram();
  redirect(`/${lang}/admin?tab=chats&tg=${r.ok ? "ok" : encodeURIComponent(r.error ?? "error")}`);
}
