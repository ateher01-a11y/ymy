import Link from "next/link";
import { db } from "@/lib/db";
import { connectBot, markChat, replyToChat, saveContacts } from "@/app/actions/support";
import { aiOn, getContacts } from "@/lib/support";
import { AdminBot } from "@/components/admin-bot";
import type { Dictionary, Locale } from "@/lib/i18n";

const card = "rounded-lg border border-slate-200 bg-white";
const field = "mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm";

/** Admin → Chats: the operator's contacts, visitors' chats with the AI consultant, the manager's replies. */
export async function AdminChats({ lang, dict, chatId, done, tgResult, limitsSaved }: { lang: Locale; dict: Dictionary; chatId?: string; done?: string; tgResult?: string; limitsSaved?: boolean }) {
  const a = dict.content.admin.chats;
  const c = await getContacts();
  const chats = await db.supportChat.findMany({ orderBy: [{ done: "asc" }, { updatedAt: "desc" }], take: 100, include: { _count: { select: { messages: true } } } });
  const open = chatId ? await db.supportChat.findUnique({ where: { id: chatId }, include: { messages: { orderBy: { createdAt: "asc" } } } }) : null;
  const leads = open ? await db.inquiry.findMany({ where: { chatId: open.id }, orderBy: { createdAt: "desc" } }) : [];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" });
  const tg = !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
  return (
    <div className="space-y-6" data-testid="admin-chats">
      <div className="space-y-1 text-sm">
        {!aiOn() && <p className="bg-amber-50 px-3 py-2 text-amber-900">{a.aiOff}</p>}
        <div className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${tg ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
          <span>{tg ? a.tgOn : a.tgOff}</span>
          {tg && (
            <form action={connectBot}>
              <input type="hidden" name="lang" value={lang} />
              <button className="border border-emerald-600 bg-white px-3 py-1 text-xs text-emerald-800 hover:bg-emerald-600 hover:text-white" data-testid="tg-connect">{a.connect}</button>
            </form>
          )}
        </div>
        {tgResult && <p className={tgResult === "ok" ? "bg-emerald-50 px-3 py-2 text-emerald-800" : "bg-red-50 px-3 py-2 text-ymyred"} role="status">{tgResult === "ok" ? a.connected : `${a.connectFailed}: ${tgResult}`}</p>}
      </div>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className={`${card} max-h-[640px] overflow-y-auto`}>
          {chats.length === 0 && <p className="p-4 text-sm text-muted">{a.noChats}</p>}
          {chats.map((ch) => (
            <Link key={ch.id} href={`/${lang}/admin?tab=chats&chat=${ch.id}`} className={`block border-b border-line px-4 py-3 text-sm last:border-0 hover:bg-slate-50 ${ch.id === chatId ? "bg-blue-50" : ""} ${ch.done ? "opacity-60" : ""}`} data-testid="admin-chat">
              <div className="font-medium">{ch.name ?? a.user}{ch.contact ? ` · ${ch.contact}` : ""}</div>
              <div className="text-xs text-muted">{date.format(ch.updatedAt)} · {ch.lang} · {ch._count.messages} {a.messages}{ch.page ? ` · ${ch.page}` : ""}</div>
            </Link>
          ))}
        </div>
        <div className={`${card} p-4`}>
          {!open && <p className="text-sm text-muted">{chats.length ? a.open : a.noChats}</p>}
          {open && (
            <div className="space-y-3 text-sm" data-testid="admin-chat-open">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{open.name ?? a.user}{open.contact ? ` · ${open.contact}` : ""} <span className="text-xs text-muted">· {open.lang}{open.page ? ` · ${open.page}` : ""}</span></div>
                <form action={markChat}>
                  <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={open.id} /><input type="hidden" name="done" value={open.done ? "0" : "1"} />
                  <button className="border border-line px-3 py-1 text-xs hover:border-navy">{open.done ? a.reopen : a.done}</button>
                </form>
              </div>
              {leads.map((l) => (
                <div key={l.id} className="border border-amber-300 bg-amber-50 px-3 py-2">
                  <b>{a.lead}:</b> {l.name}{l.phone ? ` · ${l.phone}` : ""}{l.email ? ` · ${l.email}` : ""}
                  {l.message && <p className="whitespace-pre-line">{l.message}</p>}
                </div>
              ))}
              <div className="max-h-[420px] space-y-2 overflow-y-auto">
                {open.messages.map((m) => (
                  <div key={m.id} className={m.role === "user" ? "max-w-[85%] bg-slate-100 px-3 py-2" : m.role === "operator" ? "ms-auto max-w-[85%] bg-emerald-50 px-3 py-2" : "ms-auto max-w-[85%] bg-blue-50 px-3 py-2"}>
                    <div className="text-xs text-muted">{a[m.role as "user" | "assistant" | "operator"] ?? m.role} · {date.format(m.createdAt)}</div>
                    <div className="whitespace-pre-line">{m.text}</div>
                  </div>
                ))}
              </div>
              <form action={replyToChat} className="space-y-2">
                <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={open.id} />
                <textarea name="text" required rows={3} placeholder={a.reply} className={field} data-testid="admin-chat-reply" />
                <div className="flex items-center gap-3"><button className="bg-brand px-5 py-2 text-white">{a.send}</button><span className="text-xs text-muted">{a.quiet}</span></div>
              </form>
            </div>
          )}
        </div>
      </div>
      <form action={saveContacts} className={`${card} grid gap-3 p-4 sm:grid-cols-2`} data-testid="admin-contacts">
        <input type="hidden" name="lang" value={lang} />
        <div className="sm:col-span-2"><h2 className="text-lg font-semibold">{a.contactsTitle}</h2><p className="text-sm text-muted">{a.contactsHint}</p></div>
        <label className="text-sm">{a.phone}<input name="phone" defaultValue={c.phone} className={field} /></label>
        <label className="text-sm">{a.email}<input name="email" type="email" defaultValue={c.email} className={field} /></label>
        <label className="text-sm">{a.telegram}<input name="telegram" defaultValue={c.telegram} className={field} /></label>
        <label className="text-sm">{a.whatsapp}<input name="whatsapp" defaultValue={c.whatsapp} className={field} /></label>
        <label className="text-sm sm:col-span-2">{a.hours}<input name="hours" defaultValue={c.hours} className={field} /></label>
        <label className="text-sm sm:col-span-2">{a.requisites}<textarea name="requisites" rows={5} defaultValue={c.requisites} className={field} placeholder={a.requisitesHint} /></label>
        <div className="flex items-center gap-3"><button className="bg-brand px-5 py-2 text-white">{a.save}</button>{done && <span className="text-sm text-emerald-700">{a.saved}</span>}</div>
      </form>
      <AdminBot lang={lang} dict={dict} saved={limitsSaved} />
    </div>
  );
}
