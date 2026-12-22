import { saveAnswer, saveBotLimits } from "@/app/actions/support";
import { db } from "@/lib/db";
import { BOT_MODELS, botModel, botSpend, getBotLimits, type BotError } from "@/lib/support";
import { getSetting } from "@/lib/settings";
import type { Dictionary, Locale } from "@/lib/i18n";

const card = "rounded-lg border border-slate-200 bg-white";
const field = "mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm";
const usd = (v: number) => `$${v.toFixed(2)}`;

/** Admin → Chats, lower part: the AI consultant's limits and its answer base. */
export async function AdminBot({ lang, dict, saved }: { lang: Locale; dict: Dictionary; saved?: boolean }) {
  const b = dict.content.admin.chats.bot;
  const l = await getBotLimits();
  const spend = await botSpend();
  let failed: BotError | null = null;
  try { failed = JSON.parse((await getSetting("botError")) || "null"); } catch { /* not shown */ }
  const model = botModel(l);
  const answers = await db.supportAnswer.findMany({ orderBy: [{ approved: "asc" }, { hits: "desc" }, { updatedAt: "desc" }], take: 300 });
  const pending = answers.filter((a) => !a.approved);
  const used = answers.filter((a) => a.approved);
  const spendText = b.spend
    .replace("{today}", usd(spend.today))
    .replace("{day}", l.dailyUsd ? usd(l.dailyUsd) : "∞")
    .replace("{month}", usd(spend.month))
    .replace("{mon}", l.monthlyUsd ? usd(l.monthlyUsd) : "∞");
  const check = (name: keyof typeof l, label: string) => (
    <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name={name} defaultChecked={!!l[name]} className="mt-1" />{label}</label>
  );
  const numField = (name: keyof typeof l, label: string, step = "1") => (
    <label className="text-sm">{label}<input name={name} type="number" min="0" step={step} defaultValue={String(l[name])} className={field} /></label>
  );
  const row = (a: (typeof answers)[number]) => (
    <form key={a.id} action={saveAnswer} className="space-y-2 border-b border-line p-3 last:border-0" data-testid="bot-answer">
      <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={a.id} />
      <div className="text-xs text-muted">{a.lang} · {b.src[a.source as keyof typeof b.src] ?? a.source} · {b.asked} {a.hits}</div>
      <input name="question" defaultValue={a.question} aria-label={b.question} className={field} />
      <textarea name="answer" defaultValue={a.answer} aria-label={b.answer} rows={3} className={field} />
      <div className="flex flex-wrap gap-2 text-xs">
        {!a.approved && <button name="op" value="approve" className="bg-brand px-3 py-1 text-white">{b.approve}</button>}
        <button name="op" value="save" className="border border-line px-3 py-1 hover:border-navy">{b.saveA}</button>
        {a.approved && <button name="op" value="hide" className="border border-line px-3 py-1 hover:border-navy">{b.hide}</button>}
        <button name="op" value="delete" className="border border-red-300 px-3 py-1 text-ymyred hover:bg-red-50">{b.delete}</button>
      </div>
    </form>
  );
  return (
    <>
      <form id="bot-limits" action={saveBotLimits} className={`${card} grid gap-3 p-4 sm:grid-cols-2`} data-testid="bot-limits">
        <input type="hidden" name="lang" value={lang} />
        <div className="sm:col-span-2">
          <h2 className="text-lg font-semibold">{b.title}</h2>
          <p className="text-sm" data-testid="bot-spend">{spendText}</p>
          <p className="text-sm" data-testid="bot-model">{model ? b.active.replace("{model}", model) : b.noModel}</p>
          {failed && <p className="mt-1 bg-red-50 px-3 py-2 text-sm text-red-800" data-testid="bot-error">{b.failed.replace("{at}", new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" }).format(new Date(failed.at))).replace("{model}", failed.model)} {failed.error}</p>}
          <p className="text-xs text-muted">{b.budgetNote} {b.consoleHint}</p>
        </div>
        {check("enabled", b.enabled)}
        <label className="text-sm sm:col-span-2">{b.model}
          <select name="model" defaultValue={l.model} className={field}>
            {BOT_MODELS.map((m) => <option key={m} value={m}>{b.models[m]}</option>)}
            <option value="">{b.models[""]}</option>
          </select>
        </label>
        {numField("dailyUsd", b.dailyUsd, "0.5")}
        {numField("monthlyUsd", b.monthlyUsd, "1")}
        {numField("perChat", b.perChat)}
        {numField("perIpDay", b.perIpDay)}
        {numField("chatsPerHour", b.chatsPerHour)}
        {numField("quietMin", b.quietMin)}
        {check("topicsOnly", b.topicsOnly)}
        {check("useBase", b.useBase)}
        {check("learn", b.learn)}
        {check("autoApprove", b.autoApprove)}
        <label className="text-sm sm:col-span-2">{b.rules}<textarea name="rules" rows={3} defaultValue={l.rules} className={field} /><span className="text-xs text-muted">{b.rulesHint}</span></label>
        <div className="flex items-center gap-3"><button className="bg-brand px-5 py-2 text-white">{b.save}</button>{saved && <span className="text-sm text-emerald-700">{b.saved}</span>}</div>
      </form>
      <div id="answers" className={`${card} p-4`} data-testid="bot-answers">
        <h2 className="text-lg font-semibold">{b.answersTitle}</h2>
        <p className="mb-3 text-sm text-muted">{b.answersHint}</p>
        {!answers.length && <p className="text-sm text-muted">{b.none}</p>}
        {pending.length > 0 && <><h3 className="mt-2 font-medium">{b.pending} ({pending.length})</h3><div className="border border-amber-200 bg-amber-50/40">{pending.map(row)}</div></>}
        {used.length > 0 && <><h3 className="mt-4 font-medium">{b.approved} ({used.length})</h3><div className="border border-line">{used.map(row)}</div></>}
        <form action={saveAnswer} className="mt-4 grid gap-2 border-t border-line pt-4">
          <input type="hidden" name="lang" value={lang} /><input type="hidden" name="op" value="add" /><input type="hidden" name="alang" value={lang} />
          <h3 className="font-medium">{b.add}</h3>
          <input name="question" required placeholder={b.question} className={field} />
          <textarea name="answer" required rows={3} placeholder={b.answer} className={field} />
          <div><button className="bg-brand px-5 py-2 text-white">{b.add}</button></div>
        </form>
      </div>
    </>
  );
}
