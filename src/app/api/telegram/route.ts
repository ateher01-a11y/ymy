import { NextResponse } from "next/server";
import { operatorReply, telegram, telegramSecret } from "@/lib/support";

/**
 * Telegram bot webhook: a manager replies to the bot's "new chat" message → the answer goes to the visitor's chat.
 * Connected by the "Подключить бота" button in Admin → Chats (setWebhook with a secret derived from the token).
 * Only the operator chats listed in TELEGRAM_CHAT_ID are heard.
 */
export async function POST(req: Request) {
  const secret = telegramSecret();
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  const u = (await req.json().catch(() => null)) as { message?: { chat?: { id?: number }; text?: string; reply_to_message?: { text?: string } } } | null;
  const msg = u?.message;
  const allowed = (process.env.TELEGRAM_CHAT_ID ?? "").split(/[,\s]+/).filter(Boolean);
  if (!msg?.text || !msg.chat?.id || !allowed.includes(String(msg.chat.id))) return NextResponse.json({ ok: true });
  if (msg.text.startsWith("/start") || msg.text.startsWith("/id")) {
    await telegram(`Бот YMY на связи. ID этого чата: ${msg.chat.id}. Отвечайте на мои сообщения о клиентах (Reply), и ответ уйдёт клиенту в чат на сайте.`);
    return NextResponse.json({ ok: true });
  }
  const chatId = msg.reply_to_message?.text?.match(/#c_([a-z0-9]{20,40})/i)?.[1];
  if (!chatId) return NextResponse.json({ ok: true });
  const saved = await operatorReply(chatId, msg.text);
  if (!saved) await telegram("Не нашёл этот чат на сайте.");
  return NextResponse.json({ ok: true });
}
