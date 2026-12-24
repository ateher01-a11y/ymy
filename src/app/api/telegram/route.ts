import { NextResponse } from "next/server";
import { operatorReply, telegram, telegramSecret } from "@/lib/support";
import { operatorSend, telegramIncoming } from "@/lib/manager";

/**
 * Telegram bot webhook (set by "Подключить бота" in Admin → Chats: setWebhook with a secret derived from the token).
 * - Operator chats (TELEGRAM_CHAT_ID): a Reply to a message tagged #c_<id> answers a site chat; #a_<id> answers
 *   a company through its AI manager (the bot then keeps quiet in that company for a while).
 * - Any other chat is a company that linked its Telegram in Account → AI manager (/start m_<key>): its messages
 *   go to that company's AI manager.
 */
type Update = { message?: { chat?: { id?: number; type?: string }; from?: { username?: string; first_name?: string }; text?: string; reply_to_message?: { text?: string } } };

export async function POST(req: Request) {
  const secret = telegramSecret();
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  const u = (await req.json().catch(() => null)) as Update | null;
  const msg = u?.message;
  if (!msg?.text || !msg.chat?.id) return NextResponse.json({ ok: true });
  const allowed = (process.env.TELEGRAM_CHAT_ID ?? "").split(/[,\s]+/).filter(Boolean);
  const chat = String(msg.chat.id);
  if (!allowed.includes(chat)) {
    // Only private chats with the bot: groups the bot was added to are ignored.
    if (msg.chat.type && msg.chat.type !== "private") return NextResponse.json({ ok: true });
    const who = msg.from?.username ? `@${msg.from.username}` : msg.from?.first_name;
    await telegramIncoming(chat, msg.text.slice(0, 8000), who).catch((e) => console.error("tg manager", e));
    return NextResponse.json({ ok: true });
  }
  if (msg.text.startsWith("/start") || msg.text.startsWith("/id")) {
    await telegram(`Бот YMY на связи. ID этого чата: ${msg.chat.id}. Отвечайте на мои сообщения о клиентах и компаниях (Reply), и ответ уйдёт им.`);
    return NextResponse.json({ ok: true });
  }
  const quoted = msg.reply_to_message?.text ?? "";
  const accountId = quoted.match(/#a_([a-z0-9]{20,40})/i)?.[1];
  if (accountId) {
    const sent = await operatorSend(accountId, msg.text);
    await telegram(sent ? `✓ Ушло компании (${sent.channel}${sent.status !== "sent" ? `, ${sent.status}` : ""}).` : "Не нашёл эту компанию.");
    return NextResponse.json({ ok: true });
  }
  const chatId = quoted.match(/#c_([a-z0-9]{20,40})/i)?.[1];
  if (!chatId) return NextResponse.json({ ok: true });
  const saved = await operatorReply(chatId, msg.text);
  if (!saved) await telegram("Не нашёл этот чат на сайте.");
  return NextResponse.json({ ok: true });
}
