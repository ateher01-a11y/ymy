import Link from "next/link";
import type { AiReview } from "@prisma/client";
import { decideReview, runAiNow, saveAiLimits, testAi, uploadPriceList } from "@/app/actions/ai";
import { CityOptions } from "@/components/site/landed";
import { familyName } from "@/lib/ai";
import { OPENAI_MODELS, YANDEX_MODELS, aiSpend, getAiLimits, provider } from "@/lib/ai/llm";
import { TASK_PROMPTS, systemPrompt, type Task } from "@/lib/ai/prompts";
import type { PriceRow } from "@/lib/ai/tasks";
import { countryCodes } from "@/lib/countries";
import { dbAll as db } from "@/lib/db";
import type { Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { getSetting } from "@/lib/settings";

const card = "border border-slate-200 bg-white p-4";
const field = "mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm";
const main = "bg-brand px-5 py-2 text-sm text-white";
const btn = "border border-line px-3 py-2 text-sm hover:border-navy";
const KIND_RU: Record<string, string> = { DATA: "Ставки", PRICES: "Прайс", CHANGE: "Изменение", REPAIR: "Починка" };
const TASK_RU: Record<Task, string> = { DATA: "Сверка загруженных ставок с источником", PRICES: "Чтение прайсов портов, линий и брокеров", CHANGE: "Что изменилось на странице источника", REPAIR: "Починка загрузчика" };
const STATUS_RU: Record<string, string> = { QUEUED: "в очереди", RUNNING: "ИИ читает", READY: "готово", APPROVED: "подтверждено", REJECTED: "закрыто", FAILED: "не вышло" };
const SERVICE_RU: Record<string, string> = { BROKER: "Брокер, ввоз", EXPORT_BROKER: "Брокер, вывоз", PORT_HANDLING: "Выгрузка в порту", PORT_STORAGE: "Хранение в порту", CERT: "Сертификат", INSPECTION: "Осмотр", INSURANCE: "Страхование", UNLOADING: "Выгрузка на складе", WAREHOUSE: "Склад", PAYMENT_AGENT: "Платёжный агент" };
const UNIT_RU: Record<string, string> = { SHIPMENT: "за партию", TON: "за тонну", TEU: "за 20 футов", TON_DAY: "за тонну в сутки", TEU_DAY: "за 20 футов в сутки", PCT: "%" };
const CAUSE_RU: Record<string, string> = { moved: "файл переехал", format: "изменился формат", closed: "сайт закрыл доступ", temporary: "временный сбой", unknown: "причина не ясна" };
const VAT_RU: Record<string, string> = { included: "с НДС", excluded: "без НДС", unknown: "НДС не указан" };
const VERDICT_RU: Record<string, string> = { match: "совпадает", mismatch: "расходится", unclear: "не ясно" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
type Data = { hold: string | null; changed: number; common: number; top: { code: string; before: string; now: string }[]; samples: { n: number; code: string; rate: string; excerpt: string }[]; summary: string; items: { n: number; verdict: string; sourceRate: string; quote: string; why: string }[]; proven: number[]; special?: { family: string; before: number; now: number; changed: number; broken: boolean }[] };
type Change = { summary: string; importance: string; effectiveFrom: string; action: string; quotes: string[]; links: string[] };
type Repair = { cause: string; summary: string; oldUrl: string; newUrl: string; columns: { need: string; was: string; now: string }[]; devTask: string; quotes: string[] };

/** Only http(s) addresses become links: they come from pages of others. */
const Out = ({ url }: { url: string }) => (/^https?:\/\//i.test(url) ? <a href={url} target="_blank" rel="noopener noreferrer" className="break-all text-blue-700 underline">{url}</a> : <span className="break-all">{url}</span>);
const Quotes = ({ list }: { list: string[] }) => (list.length ? <blockquote className="border-s-2 border-slate-300 ps-3 text-xs text-slate-600">{list.map((q, i) => <p key={i} className="break-words">{q}</p>)}</blockquote> : null);

/** Admin → AI data check: what the assistant found, with the operator's decision; price lists to read; budget, rules and prompts. */
export async function AdminAi({ lang, sp }: { lang: Locale; sp: SP }) {
  const all = one(sp.show) === "all", openId = one(sp.review), msg = one(sp.msg)?.slice(0, 400);
  const [limits, spend, waiting, list, open, testRaw] = await Promise.all([
    getAiLimits(), aiSpend(), db.aiReview.count({ where: { attention: true } }),
    db.aiReview.findMany({ where: all ? {} : { OR: [{ attention: true }, { status: { in: ["QUEUED", "RUNNING"] } }] }, orderBy: [{ attention: "desc" }, { createdAt: "desc" }], take: 100, select: { id: true, kind: true, title: true, status: true, attention: true, createdAt: true } }),
    openId ? db.aiReview.findUnique({ where: { id: openId } }) : null,
    getSetting("aiSelftest"),
  ]);
  const p = provider(limits.model);
  const day = new Intl.DateTimeFormat("ru", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });
  let test: { at: string; results: { name: string; error: string | null }[] } | null = null;
  try { test = testRaw ? JSON.parse(testRaw) : null; } catch { /* shown as not run */ }
  const link = (o: Record<string, string>) => `/${lang}/admin?${new URLSearchParams({ tab: "ai", ...(all ? { show: "all" } : {}), ...o })}`;
  const hidden = <input type="hidden" name="lang" value={lang} />;
  const countries = countryCodes.map((c) => ({ c, n: countryName(c, "ru") })).sort((a, b) => a.n.localeCompare(b.n, "ru"));
  return (
    <div className="space-y-6" data-testid="admin-ai">
      <div className="space-y-2 text-sm">
        <p className="text-muted">ИИ предлагает, код проверяет каждую цифру по источнику, решаете вы. Без вашего подтверждения ни одна цена и ни одна сомнительная редакция тарифа в расчёт не попадает.</p>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className={`px-2 py-1 ${p && limits.enabled ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`} data-testid="ai-state">ИИ: {!limits.enabled ? "выключен" : p ? `${p.model}, ${p.name}` : "нет ключа OPENAI_API_KEY, работает только проверка кодом"}</span>
          <span className="bg-slate-50 px-2 py-1">Потрачено за месяц ${spend.toFixed(2)} из ${limits.monthlyUsd}</span>
        </div>
        {msg && <p className="bg-emerald-50 px-3 py-2 text-emerald-900" role="status" data-testid="ai-msg">{msg}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href={`/${lang}/admin?tab=ai`} className={`rounded-full border px-3 py-1 ${all ? "border-slate-300 bg-white" : "border-blue-700 bg-blue-700 text-white"}`}>Ждут решения ({waiting})</Link>
        <Link href={`/${lang}/admin?tab=ai&show=all`} className={`rounded-full border px-3 py-1 ${all ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white"}`}>Все</Link>
        <form action={runAiNow} className="ms-auto">{hidden}<button className={btn}>Обработать очередь сейчас</button></form>
      </div>

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="max-h-[640px] overflow-y-auto border border-slate-200 bg-white">
          {!list.length && <p className="p-4 text-sm text-muted">Всё разобрано.</p>}
          {list.map((r) => (
            <Link key={r.id} href={link({ review: r.id })} className={`block border-b border-line px-4 py-3 text-sm last:border-0 hover:bg-slate-50 ${r.id === openId ? "bg-blue-50" : ""}`} data-testid="ai-row">
              <span className="block break-words font-medium">{r.title}</span>
              <span className="text-xs text-muted">{KIND_RU[r.kind]}, {STATUS_RU[r.status]}, {day.format(r.createdAt)}</span>
            </Link>
          ))}
        </div>
        <div className={card}>
          {open ? <Review r={open} lang={lang} day={day} /> : <p className="text-sm text-muted">Выберите запись слева.</p>}
        </div>
      </div>

      <form action={uploadPriceList} className={`${card} grid gap-3 text-sm sm:grid-cols-3`} data-testid="ai-upload">
        {hidden}
        <div className="sm:col-span-3">
          <h2 className="text-lg font-semibold">Прочитать прайс</h2>
          <p className="text-muted">PDF с текстом, Excel (.xlsx), CSV или страница сайта. Сканы ИИ пока не читает. Почта и телефоны из прайса в ИИ не отправляются.</p>
        </div>
        <label>Партнёр<input name="partner" required maxLength={120} className={field} /></label>
        <label>Страна услуг<select name="country" defaultValue="RU" className={field}>{countries.map((c) => <option key={c.c} value={c.c}>{c.n}</option>)}</select></label>
        <label>Город или порт, если прайс только для него<select name="city" className={field}><option value=""></option><CityOptions lang={lang} /></select></label>
        <label>Файл<input type="file" name="file" accept=".pdf,.xlsx,.csv,.txt,.html" className={field} /></label>
        <label className="sm:col-span-2">Или ссылка на прайс<input name="url" type="url" placeholder="https://" className={field} /></label>
        <div className="sm:col-span-3"><button className={main} data-testid="ai-upload-send">Прочитать</button></div>
      </form>

      <form action={saveAiLimits} className={`${card} grid gap-3 text-sm sm:grid-cols-3`} data-testid="ai-limits">
        {hidden}
        <h2 className="text-lg font-semibold sm:col-span-3">Настройки</h2>
        <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={limits.enabled} /> ИИ включён</label>
        <label>Модель
          <select name="model" defaultValue={limits.model} className={field}>
            <option value="">обычная{p ? ` (${provider()?.model})` : ""}</option>
            {Object.entries(p?.name === "ChatGPT" ? OPENAI_MODELS : p?.name === "Yandex AI Studio" ? YANDEX_MODELS : {}).map(([m, [i, o]]) => <option key={m} value={m}>{m}: ${i} / ${o} за 1 млн токенов</option>)}
          </select>
        </label>
        <label>Лимит в месяц, $ (0 = не тратить)<input name="monthlyUsd" inputMode="decimal" defaultValue={limits.monthlyUsd} className={field} /></label>
        <label className="sm:col-span-3">Ваши правила, добавляются ко всем промтам<textarea name="rules" rows={3} maxLength={3000} defaultValue={limits.rules} className={field} placeholder="Например: у терминала Бронка цены всегда без НДС" /></label>
        <div className="sm:col-span-3"><button className={main}>Сохранить</button></div>
      </form>

      <section className={`${card} space-y-3 text-sm`}>
        <h2 className="text-lg font-semibold">Проверка модели на примерах</h2>
        <p className="text-muted">Шесть маленьких заданий с известным ответом. Запустите после подключения ключа и после смены модели или правил.</p>
        {test && <ul className="space-y-1" data-testid="ai-test">{test.results.map((r) => <li key={r.name} className={r.error ? "text-red-700" : "text-emerald-800"}>{r.error ? "✕" : "✓"} {r.name}{r.error ? `: ${r.error}` : ""}</li>)}<li className="text-xs text-muted">{day.format(new Date(test.at))}</li></ul>}
        <form action={testAi}>{hidden}<button className={btn}>Запустить примеры</button></form>
      </section>

      <section className={`${card} space-y-2 text-sm`} data-testid="ai-prompts">
        <h2 className="text-lg font-semibold">Промты</h2>
        {(Object.keys(TASK_PROMPTS) as Task[]).map((t) => (
          <details key={t}><summary className="cursor-pointer">{TASK_RU[t]}</summary><pre className="mt-2 whitespace-pre-wrap break-words bg-slate-50 p-3 text-xs">{systemPrompt(t, limits.rules)}</pre></details>
        ))}
      </section>
    </div>
  );
}

function Review({ r, lang, day }: { r: AiReview; lang: Locale; day: Intl.DateTimeFormat }) {
  const ready = r.status === "READY";
  const data = r.kind === "DATA" ? (r.output as Data | null) : null;
  const prices = r.kind === "PRICES" ? (r.output as { rows: PriceRow[]; skipped: { name: string; reason: string }[] } | null) : null;
  const change = r.kind === "CHANGE" ? (r.output as Change | null) : null;
  const repair = r.kind === "REPAIR" ? (r.output as Repair | null) : null;
  const applicable = !!data?.hold || !!prices?.rows.some((x) => !x.bad.length) || (repair?.cause === "moved" && !r.problems.length);
  const wrong = !!data?.hold && data.proven.length > 1; // the source disagrees with what was read: refusing is the safe choice
  return (
    <form action={decideReview} className="space-y-4 text-sm" data-testid="ai-review">
      <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={r.id} />
      <div>
        <h2 className="break-words text-lg font-semibold">{r.title}</h2>
        <p className="text-xs text-muted">{STATUS_RU[r.status]}, {day.format(r.doneAt ?? r.createdAt)}{r.model ? `, ${r.model}` : ""}</p>
      </div>
      {r.error && <p className="break-words bg-red-50 px-3 py-2 text-red-800">{r.error}</p>}
      {r.problems.length > 0 && <ul className="list-disc bg-amber-50 py-2 pe-3 ps-7 text-amber-900" data-testid="ai-problems">{r.problems.map((x, i) => <li key={i} className="break-words">{x}</li>)}</ul>}

      {data && (
        <>
          {data.hold ? <p className="font-medium">Редакция не загружена: {data.hold}. Работают прежние ставки.</p> : <p>Редакция загружена. Общая ставка изменилась у {data.changed} кодов из {data.common}.</p>}
          {data.summary && <p>{data.summary}</p>}
          {data.items.length > 0 && (
            <div className="overflow-x-auto"><table className="w-full text-start"><thead className="text-xs text-muted"><tr>{["Код", "Прочитано", "ИИ: сверка с источником"].map((h) => <th key={h} className="py-1 pe-4 text-start font-normal">{h}</th>)}</tr></thead>
              <tbody>{data.samples.map((s) => { const i = data.items.find((x) => x.n === s.n); return (
                <tr key={s.n} className="border-t border-slate-100 align-top"><td className="py-1 pe-4 tabular-nums">{s.code}</td><td className="py-1 pe-4 whitespace-nowrap">{s.rate}</td>
                  <td className="py-1"><span className={data.proven.includes(s.n) ? "font-medium text-red-700" : ""}>{VERDICT_RU[i?.verdict ?? ""] ?? "нет ответа"}{i?.verdict === "mismatch" ? `: в источнике ${i.sourceRate}` : ""}</span>{i?.why && <span className="block text-xs text-muted">{i.why}</span>}
                    <details className="text-xs text-muted"><summary className="cursor-pointer">строка источника</summary><pre className="max-w-xl whitespace-pre-wrap break-words">{s.excerpt}</pre></details></td></tr>); })}</tbody></table></div>
          )}
          {!!data.special?.length && <details open={data.special.some((f) => f.broken)}><summary className="cursor-pointer">Льготы, ставки отдельных стран и защитные пошлины: {data.special.length}</summary><ul className="mt-1 text-xs" data-testid="ai-special">{data.special.map((f) => <li key={f.family} className={f.broken ? "text-red-700" : ""}>{familyName(f.family)}: было кодов {f.before}, стало {f.now}, другая ставка у {f.changed}</li>)}</ul></details>}
          {data.top.length > 0 && <details open={!!data.hold}><summary className="cursor-pointer">Самые большие изменения: {data.top.length}</summary><ul className="mt-1 columns-1 text-xs sm:columns-2">{data.top.map((t) => <li key={t.code} className="tabular-nums">{t.code}: было {t.before}, стало {t.now}</li>)}</ul></details>}
        </>
      )}

      {prices && (
        <>
          {!prices.rows.length && <p>Подходящих цен в документе не нашлось.</p>}
          <div className="divide-y divide-slate-100">
            {prices.rows.map((x, i) => (
              <label key={i} className="flex gap-3 py-2" data-testid="ai-price">
                <input type="checkbox" name="row" value={i} defaultChecked={!x.bad.length} disabled={!ready || x.bad.length > 0} className="mt-1" />
                <span className="min-w-0"><span className="font-medium">{SERVICE_RU[x.kind] ?? x.kind}: {x.price} {x.currency} {UNIT_RU[x.unit] ?? x.unit}</span>{x.minPrice ? `, минимум ${x.minPrice}` : ""}{x.validUntil ? `, до ${x.validUntil}` : ""}, {VAT_RU[x.vat]}
                  <span className="block break-words text-slate-600">{x.name}</span>
                  <span className="block break-words text-xs text-muted">{x.page ? `${x.page}: ` : ""}«{x.quote}»</span>
                  {x.bad.length > 0 && <span className="block text-xs text-red-700">Не прошла проверку: {x.bad.join("; ")}</span>}</span>
              </label>
            ))}
          </div>
          {ready && applicable && <label className="flex items-center gap-2"><input type="checkbox" name="replace" defaultChecked /> Заменить прежние цены этого партнёра на те же услуги</label>}
          {prices.skipped.length > 0 && <details><summary className="cursor-pointer">ИИ пропустил: {prices.skipped.length}</summary><ul className="mt-1 space-y-1 text-xs">{prices.skipped.map((s, i) => <li key={i} className="break-words">{s.name}: {s.reason}</li>)}</ul></details>}
        </>
      )}

      {change && (
        <>
          <p className="font-medium">{change.summary}</p>
          {change.effectiveFrom && <p>Действует с {change.effectiveFrom}.</p>}
          {change.action && <p>Что сделать: {change.action}</p>}
          <Quotes list={change.quotes} />
          {change.links.map((l) => <p key={l}><Out url={l} /></p>)}
          <p>Источник: <Out url={r.subject} /></p>
        </>
      )}

      {repair && (
        <>
          <p className="font-medium">{repair.summary}</p>
          <p>Причина: {CAUSE_RU[repair.cause]}.</p>
          {repair.cause === "moved" && <p>Новый адрес: <Out url={repair.newUrl} /></p>}
          {repair.columns.length > 0 && <ul className="list-disc ps-5">{repair.columns.map((c, i) => <li key={i} className="break-words">{c.need}: было «{c.was || "не известно"}», теперь «{c.now}»</li>)}</ul>}
          <Quotes list={repair.quotes} />
          {repair.devTask && <div><p className="text-xs text-muted">Задание на починку, можно переслать Claude:</p><pre className="whitespace-pre-wrap break-words bg-slate-50 p-3 text-xs">{repair.devTask}</pre></div>}
        </>
      )}

      {["READY", "FAILED"].includes(r.status) && (
        <div className="flex flex-wrap gap-3">
          {ready && applicable && <button name="op" value="approve" className={wrong ? btn : main} data-testid="ai-approve">{data ? "Загрузить эту редакцию" : prices ? "Добавить отмеченные цены" : "Применить новый адрес и проверить"}</button>}
          <button name="op" value="dismiss" className={wrong ? main : btn} data-testid="ai-dismiss">{data?.hold ? "Отклонить, оставить прежние ставки" : "Закрыть"}</button>
        </div>
      )}
    </form>
  );
}
