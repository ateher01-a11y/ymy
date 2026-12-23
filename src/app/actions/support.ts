"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { hasLocale } from "@/lib/i18n";
import { SETTINGS_TAG, setSetting } from "@/lib/settings";
import { updateTag } from "next/cache";
import { BOT_MODELS, connectTelegram, operatorReply, type BotLimits } from "@/lib/support";

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");
const s = (fd: FormData, k: string, max = 120) => String(fd.get(k) ?? "").trim().slice(0, max);

/** Admin: contacts shown in the chat widget and on the Contacts page. */
export async function saveContacts(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const v = { phone: s(fd, "phone", 40), email: s(fd, "email"), telegram: s(fd, "telegram"), whatsapp: s(fd, "whatsapp", 40), hours: s(fd, "hours"), requisites: s(fd, "requisites", 2000) };
  await setSetting("contacts", JSON.stringify(Object.fromEntries(Object.entries(v).filter(([, x]) => x))));
  updateTag(SETTINGS_TAG); // the Contacts page reads them from a cached read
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

const num = (fd: FormData, k: string, max: number) => {
  const v = Number(String(fd.get(k) ?? "").replace(",", "."));
  return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0;
};

/** Admin: the AI consultant's limits (budget, message limits, model, rules). */
export async function saveBotLimits(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const model = String(fd.get("model") ?? "");
  const v: BotLimits = {
    enabled: fd.get("enabled") === "on",
    dailyUsd: num(fd, "dailyUsd", 10_000),
    monthlyUsd: num(fd, "monthlyUsd", 100_000),
    perChat: Math.round(num(fd, "perChat", 1000)),
    perIpDay: Math.round(num(fd, "perIpDay", 10_000)),
    chatsPerHour: Math.round(num(fd, "chatsPerHour", 1000)),
    quietMin: Math.round(num(fd, "quietMin", 24 * 60)),
    topicsOnly: fd.get("topicsOnly") === "on",
    model: (BOT_MODELS as readonly string[]).includes(model) ? model : "",
    rules: String(fd.get("rules") ?? "").trim().slice(0, 3000),
    useBase: fd.get("useBase") === "on",
    learn: fd.get("learn") === "on",
    autoApprove: fd.get("autoApprove") === "on",
  };
  await setSetting("botLimits", JSON.stringify(v));
  redirect(`/${lang}/admin?tab=chats&limits=1#bot-limits`);
}

/** Admin: answer base — approve / save an edit / hide / delete / add by hand. */
export async function saveAnswer(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const id = s(fd, "id", 40);
  const op = s(fd, "op", 20);
  const question = String(fd.get("question") ?? "").trim().slice(0, 1000);
  const answer = String(fd.get("answer") ?? "").trim().slice(0, 4000);
  if (op === "delete" && id) await db.supportAnswer.delete({ where: { id } }).catch(() => null);
  else if (op === "add" && question && answer) await db.supportAnswer.create({ data: { lang: s(fd, "alang", 5) || lang, question, answer, source: "manual", approved: true } });
  else if (id && (op === "approve" || op === "save" || op === "hide"))
    await db.supportAnswer.update({
      where: { id },
      data: { ...(question ? { question } : {}), ...(answer ? { answer } : {}), ...(op === "approve" ? { approved: true } : op === "hide" ? { approved: false } : {}) },
    }).catch(() => null);
  redirect(`/${lang}/admin?tab=chats#answers`);
}
