import Link from "next/link";
import type { ManagerStage, Prisma } from "@prisma/client";
import { managerAdmin, runManagersNow, saveManagerLimits } from "@/app/actions/manager";
import { dbAll as db } from "@/lib/db";
import { locales, type Locale } from "@/lib/i18n";
import { getManagerLimits, inboxFor, managerSpend } from "@/lib/manager";
import { pickModel } from "@/lib/manager/llm";
import { BOT_MODELS } from "@/lib/support";

const card = "border border-slate-200 bg-white";
const field = "mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm";
const btn = "border border-line px-3 py-1 text-xs hover:border-navy";

const STAGES: ManagerStage[] = ["NEW", "CONTACTED", "REPLIED", "CLAIMED", "PROFILE", "PRODUCTS", "ACTIVE", "DEAL", "LOST"];
const STAGE_RU: Record<ManagerStage, string> = {
  NEW: "Новая", CONTACTED: "Написали", REPLIED: "Ответили", CLAIMED: "В кабинете", PROFILE: "Профиль заполнен",
  PRODUCTS: "Есть товары", ACTIVE: "Карточки в порядке", DEAL: "Сделка", LOST: "Отказ",
};
const AUTHOR_RU: Record<string, string> = { company: "Компания", bot: "ИИ", operator: "Вы", system: "Система" };
const FILTERS: [string, string][] = [["attention", "Нужен человек"], ["unread", "Новые"], ["all", "Все"], ["drafts", "Черновики"], ["optout", "Отписались"]];

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/**
 * Admin → AI managers: every company's correspondence with its AI manager in one place.
 * The operator sees who needs a human first, takes a conversation over (the bot steps back), sends drafts,
 * edits what the bot remembers, and sets the managers' limits.
 */
export async function AdminManagers({ lang, sp }: { lang: Locale; sp: SP }) {
  const filter = one(sp.f) ?? "attention";
  const q = (one(sp.q) ?? "").trim();
  const stage = STAGES.includes(one(sp.stage) as ManagerStage) ? (one(sp.stage) as ManagerStage) : undefined;
  const accId = one(sp.acc);
  const where: Prisma.ManagedAccountWhereInput = {
    ...(filter === "attention" ? { OR: [{ escalated: true }, { unread: true }] } : {}),
    ...(filter === "unread" ? { unread: true } : {}),
    ...(filter === "drafts" ? { messages: { some: { status: "draft" } } } : {}),
    ...(filter === "optout" ? { optOut: true } : {}),
    ...(stage ? { stage } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { emails: { has: q.toLowerCase() } }] } : {}),
  };
  const [list, funnel, attention, limits, spend] = await Promise.all([
    db.managedAccount.findMany({ where, orderBy: [{ escalated: "desc" }, { unread: "desc" }, { updatedAt: "desc" }], take: 100, include: { _count: { select: { messages: true } } } }),
    db.managedAccount.groupBy({ by: ["stage"], _count: true }),
    db.managedAccount.count({ where: { OR: [{ escalated: true }, { unread: true }] } }),
    getManagerLimits(),
    managerSpend(),
  ]);
  const open = accId
    ? await db.managedAccount.findUnique({ where: { id: accId }, include: { messages: { orderBy: { createdAt: "asc" }, take: 300 }, company: { select: { slug: true, id: true } }, producer: { select: { slug: true, stage: true } } } })
    : null;
  if (open?.unread) await db.managedAccount.update({ where: { id: open.id }, data: { unread: false } });
  const date = new Intl.DateTimeFormat("ru", { dateStyle: "short", timeStyle: "short" });
  const count = (s: ManagerStage) => funnel.find((f) => f.stage === s)?._count ?? 0;
  const model = pickModel(limits.model);
  const mail = !!(process.env.RESEND_API_KEY && (process.env.MANAGER_FROM || process.env.MAIL_FROM));
  const inbox = !!process.env.MANAGER_INBOX;
  const tg = !!process.env.TELEGRAM_BOT_TOKEN;
  const human = open && (open.paused || (open.humanUntil && open.humanUntil > new Date()));
  const link = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams({ tab: "managers", f: filter, ...(q ? { q } : {}), ...(stage ? { stage } : {}) });
    for (const [k, v] of Object.entries(o)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    return `/${lang}/admin?${p}`;
  };
  const run = one(sp.run);

  return (
    <div className="space-y-6" data-testid="admin-managers">
      <div className="space-y-1 text-sm">
        <p className="text-muted">
          У каждой компании (зарегистрированной и неподтверждённой страницы производителя) свой ИИ-менеджер: ведёт переписку, помогает заполнить и улучшить карточки, двигает по воронке и зовёт вас в Telegram только когда нужен человек (условия сделки, споры, жалобы, юридические вопросы). Ваш ответ здесь или Reply в Telegram уходит компании, и бот молчит {limits.takeoverHours} ч.
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className={`px-2 py-1 ${model && limits.enabled ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>ИИ: {limits.enabled ? (model ?? "нет ключа OPENAI_API_KEY / ANTHROPIC_API_KEY") : "выключен"}{limits.mode === "draft" ? " · режим черновиков" : ""}</span>
          <span className="bg-slate-50 px-2 py-1">Потрачено: сегодня ${spend.today.toFixed(2)} из ${limits.dailyUsd} · месяц ${spend.month.toFixed(2)} из ${limits.monthlyUsd}</span>
          <span className={`px-2 py-1 ${mail ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>Почта: {mail ? "отправка есть" : "нет RESEND_API_KEY / MAIL_FROM — письма не уходят, сообщения видны только в кабинете"}</span>
          <span className={`px-2 py-1 ${inbox ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>Ответы на письма: {inbox ? `приходят на ${process.env.MANAGER_INBOX}` : "MANAGER_INBOX не задан — ответы компаний на письма бот не увидит"}</span>
          <span className={`px-2 py-1 ${tg ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>Telegram: {tg ? "эскалации приходят вам" : "нет TELEGRAM_BOT_TOKEN"}</span>
        </div>
        {run && <p className="bg-emerald-50 px-3 py-2 text-emerald-800" role="status">Запуск: {run}</p>}
      </div>

      <div className="flex flex-wrap gap-2 text-xs" data-testid="manager-funnel">
        {STAGES.map((s) => (
          <Link key={s} href={link({ stage: stage === s ? undefined : s, acc: undefined })} className={`border px-2 py-1 ${stage === s ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>
            {STAGE_RU[s]}: <b>{count(s)}</b>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {FILTERS.map(([k, label]) => (
          <Link key={k} href={link({ f: k, acc: undefined })} className={`rounded-full border px-3 py-1 ${filter === k ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white"}`}>
            {label}{k === "attention" && attention ? ` (${attention})` : ""}
          </Link>
        ))}
        <form className="ms-auto flex gap-2" action={`/${lang}/admin`}>
          <input type="hidden" name="tab" value="managers" /><input type="hidden" name="f" value="all" />
          <input name="q" defaultValue={q} placeholder="Компания или e-mail" className="border border-slate-300 px-2 py-1 text-sm" />
          <button className={btn}>Найти</button>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className={`${card} max-h-[720px] overflow-y-auto`}>
          {list.length === 0 && <p className="p-4 text-sm text-muted">Пусто.</p>}
          {list.map((x) => (
            <Link key={x.id} href={link({ acc: x.id })} className={`block border-b border-line px-4 py-3 text-sm last:border-0 hover:bg-slate-50 ${x.id === accId ? "bg-blue-50" : ""}`} data-testid="manager-row">
              <div className="font-medium">
                {x.escalated && "🧑‍💼 "}{x.unread && "● "}{x.name}
              </div>
              <div className="text-xs text-muted">
                {STAGE_RU[x.stage]} · {x.country ?? "—"} · {x.lang}{x.score != null ? ` · ${x.score}%` : ""} · {x._count.messages} сообщ.{x.optOut ? " · отписались" : ""}
              </div>
              {x.escalated && x.escalation && <div className="mt-1 line-clamp-2 text-xs text-amber-800">{x.escalation}</div>}
            </Link>
          ))}
        </div>

        <div className={`${card} p-4`}>
          {!open && <p className="text-sm text-muted">Выберите компанию слева.</p>}
          {open && (
            <div className="space-y-4 text-sm" data-testid="manager-open">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-semibold">{open.name}</div>
                  <div className="text-xs text-muted">
                    {STAGE_RU[open.stage]} · {open.country ?? "—"} · язык {open.lang}{open.score != null ? ` · карточки ${open.score}%` : ""}
                    {open.email ? ` · ${open.email}` : " · e-mail неизвестен"}
                    {open.telegramChatId ? " · Telegram подключён" : ""}
                    {open.nextAt ? ` · следующее касание ${date.format(open.nextAt)}` : ""}
                  </div>
                  <div className="mt-1 flex gap-3 text-xs">
                    {open.company && <Link className="text-brand" href={`/${lang}/companies/${open.company.slug ?? open.company.id}`}>страница компании</Link>}
                    {open.producer && <Link className="text-brand" href={`/${lang}/producers/${open.producer.slug}`}>страница производителя ({open.producer.stage})</Link>}
                    {inboxFor(open.id) && <span className="text-muted">ответы: {inboxFor(open.id)}</span>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["resolve", "takeover", "release", "pause", "optout"] as const).map((op) =>
                    op === "resolve" && !open.escalated ? null : op === "release" && !human ? null : op === "pause" && open.paused ? null : op === "takeover" && human ? null : (
                      <form key={op} action={managerAdmin}>
                        <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={open.id} /><input type="hidden" name="op" value={op} />
                        <button className={btn} data-testid={`manager-${op}`}>
                          {op === "resolve" ? "✓ Вопрос решён" : op === "takeover" ? `Веду сам (${limits.takeoverHours} ч)` : op === "release" ? "Вернуть боту" : op === "pause" ? "Выключить бота для компании" : open.optOut ? "Снять отписку" : "Отписать"}
                        </button>
                      </form>
                    ),
                  )}
                </div>
              </div>
              {open.escalated && <div className="border border-amber-300 bg-amber-50 px-3 py-2"><b>Ждёт вас:</b> {open.escalation}</div>}
              {human && <div className="bg-emerald-50 px-3 py-2 text-emerald-800">Бот молчит: {open.paused ? "выключен для этой компании" : `вы ведёте переписку до ${date.format(open.humanUntil!)}`}.</div>}

              <div className="max-h-[480px] space-y-2 overflow-y-auto" data-testid="manager-messages">
                {open.messages.map((m) => (
                  <div
                    key={m.id}
                    className={
                      m.direction === "internal" ? "mx-auto max-w-[90%] bg-amber-50/60 px-3 py-1 text-xs text-slate-600"
                        : m.direction === "in" ? "max-w-[85%] bg-slate-100 px-3 py-2"
                        : m.author === "operator" ? "ms-auto max-w-[85%] bg-emerald-50 px-3 py-2"
                        : `ms-auto max-w-[85%] px-3 py-2 ${m.status === "draft" ? "border border-dashed border-blue-400 bg-white" : "bg-blue-50"}`
                    }
                  >
                    <div className="text-xs text-muted">
                      {AUTHOR_RU[m.author] ?? m.author} · {m.channel} · {date.format(m.createdAt)}
                      {m.status !== "sent" ? ` · ${m.status === "draft" ? "черновик" : m.status === "failed" ? "не ушло" : "некуда отправить"}` : ""}
                      {m.costUsd ? ` · $${m.costUsd.toFixed(4)}` : ""}
                      {m.subject ? ` · ${m.subject}` : ""}
                    </div>
                    {m.status === "draft" ? (
                      <form action={managerAdmin} className="mt-1 space-y-1">
                        <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={open.id} /><input type="hidden" name="msg" value={m.id} />
                        <textarea name="text" rows={6} defaultValue={m.text} className={field} />
                        <div className="flex gap-2">
                          <button name="op" value="draft" className="bg-brand px-3 py-1 text-xs text-white">Отправить</button>
                          <button name="op" value="dropdraft" className={btn}>Удалить</button>
                        </div>
                      </form>
                    ) : (
                      <div className="whitespace-pre-line break-words">{m.text}</div>
                    )}
                  </div>
                ))}
              </div>

              <form action={managerAdmin} className="space-y-2">
                <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={open.id} />
                <textarea name="text" required rows={3} placeholder="Ответ компании от вас (бот после этого замолчит) или заметка для бота" className={field} data-testid="manager-reply" />
                <div className="flex flex-wrap items-center gap-2">
                  <select name="channel" className="border border-slate-300 px-2 py-2 text-sm" defaultValue="">
                    <option value="">канал: как писали последний раз</option>
                    <option value="email">e-mail</option>
                    <option value="site">кабинет на сайте</option>
                    <option value="telegram">Telegram</option>
                  </select>
                  <button name="op" value="send" className="bg-brand px-5 py-2 text-white">Отправить компании</button>
                  <button name="op" value="note" className={btn}>Заметка для бота (компания не видит)</button>
                </div>
              </form>

              <form action={managerAdmin} className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
                <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={open.id} /><input type="hidden" name="op" value="save" />
                <label className="sm:col-span-2">Что бот помнит о компании<textarea name="memory" rows={5} defaultValue={open.memory} className={field} /></label>
                <label>Этап воронки
                  <select name="stage" defaultValue={open.stage} className={field}>{STAGES.map((s) => <option key={s} value={s}>{STAGE_RU[s]}</option>)}</select>
                </label>
                <label>Язык переписки
                  <select name="alang" defaultValue={open.lang} className={field}>{locales.map((l) => <option key={l} value={l}>{l}</option>)}</select>
                </label>
                <label>Основной e-mail<input name="email" type="email" defaultValue={open.email ?? ""} className={field} /></label>
                <label>Следующее касание<input name="nextAt" type="datetime-local" defaultValue={open.nextAt ? new Date(open.nextAt.getTime() + 3 * 3600_000).toISOString().slice(0, 16) : ""} className={field} /></label>
                <label className="sm:col-span-2">Зачем (бот прочитает)<input name="nextNote" defaultValue={open.nextNote ?? ""} className={field} /></label>
                <div><button className="bg-brand px-5 py-2 text-white">Сохранить</button></div>
              </form>
            </div>
          )}
        </div>
      </div>

      <form id="manager-limits" action={saveManagerLimits} className={`${card} grid gap-3 p-4 text-sm sm:grid-cols-3`} data-testid="manager-limits">
        <input type="hidden" name="lang" value={lang} />
        <div className="sm:col-span-3">
          <h2 className="text-lg font-semibold">Настройки ИИ-менеджеров</h2>
          {one(sp.saved) && <p className="text-emerald-700">Сохранено.</p>}
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={limits.enabled} /> ИИ отвечает компаниям</label>
        <label>Режим
          <select name="mode" defaultValue={limits.mode} className={field}><option value="auto">сразу отправлять</option><option value="draft">черновики: отправляю я</option></select>
        </label>
        <label>Модель
          <select name="model" defaultValue={limits.model} className={field}>
            <option value="">авто (ChatGPT, если есть ключ)</option>
            {BOT_MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label>Лимит в день, $<input name="dailyUsd" defaultValue={limits.dailyUsd} className={field} /></label>
        <label>Лимит в месяц, $<input name="monthlyUsd" defaultValue={limits.monthlyUsd} className={field} /></label>
        <label>Ответов бота одной компании в сутки<input name="perAccountDay" defaultValue={limits.perAccountDay} className={field} /></label>
        <label>Писем первыми в день (все компании)<input name="sendsPerDay" defaultValue={limits.sendsPerDay} className={field} /></label>
        <label>Напоминания без ответа, через сколько дней<input name="followupDays" defaultValue={limits.followupDays.join(", ")} className={field} /></label>
        <label>Бот молчит после вашего ответа, часов<input name="takeoverHours" defaultValue={limits.takeoverHours} className={field} /></label>
        <label className="flex items-center gap-2 sm:col-span-3"><input type="checkbox" name="coldFollowups" defaultChecked={limits.coldFollowups} /> Напоминать производителям, которым ушло приглашение (этап «Написали» в каталоге производителей)</label>
        <label className="sm:col-span-3">Ваши правила для бота<textarea name="rules" rows={4} defaultValue={limits.rules} className={field} placeholder="Например: скидки на тариф не обещать; по нефтепродуктам сразу звать меня" /></label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <button className="bg-brand px-5 py-2 text-white">Сохранить</button>
        </div>
      </form>
      <form action={runManagersNow} className="flex items-center gap-2 text-sm">
        <input type="hidden" name="lang" value={lang} />
        <input name="max" defaultValue="20" className="w-20 border border-slate-300 px-2 py-1" />
        <button className={btn} data-testid="manager-run">Запустить сейчас: создать менеджеров и отправить напоминания (не больше N)</button>
      </form>
    </div>
  );
}
