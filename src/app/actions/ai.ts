"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { addPriceList, aiOn, approve, dismiss, runQueue } from "@/lib/ai";
import { OPENAI_MODELS, YANDEX_MODELS, getAiLimits, type AiLimits } from "@/lib/ai/llm";
import { EXAMPLES } from "@/lib/ai/selftest";
import { filePages } from "@/lib/ai/text";
import { countryCodes } from "@/lib/countries";
import { egress } from "@/lib/egress";
import { cityById } from "@/lib/geo";
import { hasLocale, type Locale } from "@/lib/i18n";
import { knownPlaces } from "@/lib/partner-rates-server";
import { setSetting } from "@/lib/settings";

const langOf = (fd: FormData): Locale => (hasLocale(String(fd.get("lang"))) ? (String(fd.get("lang")) as Locale) : "ru");
const s = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const back = (lang: Locale, msg: string, review?: string): never => redirect(`/${lang}/admin?tab=ai${review ? `&review=${review}` : ""}&msg=${encodeURIComponent(msg.slice(0, 400))}`);
const MAX_FILE = 9_000_000;

/** Admin → AI data check: budget, model, own rules. */
export async function saveAiLimits(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const usd = Number(s(fd, "monthlyUsd").replace(",", "."));
  const model = s(fd, "model", 60);
  const v: AiLimits = { enabled: fd.get("enabled") === "on", model: model in YANDEX_MODELS || model in OPENAI_MODELS ? model : "", monthlyUsd: usd >= 0 && usd <= 10_000 ? usd : (await getAiLimits()).monthlyUsd, rules: s(fd, "rules", 3000) };
  await setSetting("aiLimits", JSON.stringify(v));
  back(lang, "Настройки сохранены.");
}

/** A partner's price list, a file or an address: the text is taken here, the model reads it after the answer. */
export async function uploadPriceList(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  if (!(await aiOn())) back(lang, "ИИ не подключён или выключен: прайс прочитать нечем.");
  const partner = s(fd, "partner", 120), country = s(fd, "country", 2), url = s(fd, "url", 1000), f = fd.get("file");
  const c = cityById(s(fd, "city", 60));
  if (!partner || !countryCodes.includes(country)) back(lang, "Укажите партнёра и страну.");
  if (c && c.country !== country) back(lang, "Город и страна не совпадают.");
  let bytes: Uint8Array, name: string;
  try {
    if (f instanceof File && f.size) {
      if (f.size > MAX_FILE) throw new Error("файл больше 9 МБ");
      bytes = new Uint8Array(await f.arrayBuffer());
      name = f.name;
    } else if (url) {
      const r = await egress(url, { timeoutMs: 40_000, maxBytes: MAX_FILE });
      if (r.status !== 200) throw new Error(`сайт ответил ${r.status}`);
      bytes = new Uint8Array(r.body);
      name = decodeURIComponent(new URL(url).pathname.split("/").pop() || new URL(url).host);
    } else throw new Error("нужен файл или ссылка");
  } catch (e) {
    return back(lang, `Файл не получен: ${(e as Error).message}`);
  }
  const pages = await filePages(bytes, name.slice(0, 80)).catch(() => []);
  const chars = pages.reduce((n, p) => n + p.lines.join("").length, 0);
  if (chars < 40) return back(lang, "В файле нет текста. Скорее всего это скан или старый формат .xls/.doc: попросите у партнёра Excel (.xlsx) или PDF с текстом.");
  if (chars > 600_000) return back(lang, "Файл слишком длинный. Оставьте в нём только страницы с ценами.");
  const r = await addPriceList({ partner, country, city: c?.id ?? "", file: name.slice(0, 120), pages, ...(url ? { url } : {}) });
  after(() => runQueue(60_000, r.id).catch(() => null));
  back(lang, "Прайс принят, ИИ читает его. Обновите страницу через минуту.", r.id);
}

export async function decideReview(fd: FormData) {
  const lang = langOf(fd);
  const user = await requireAdmin(lang);
  const id = s(fd, "id", 60);
  const msg = fd.get("op") === "approve"
    ? await approve(id, user.id, { rows: fd.getAll("row").map(Number).filter(Number.isInteger), replace: fd.get("replace") === "on" })
    : await dismiss(id, user.id);
  back(lang, msg);
}

export async function runAiNow(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const r = await runQueue(120_000);
  back(lang, "off" in r ? "ИИ не подключён или выключен." : `Обработано: ${r.done}, не вышло: ${r.failed}.`);
}

/** Runs the examples with known answers on the connected model. */
export async function testAi(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  if (!(await aiOn())) back(lang, "ИИ не подключён или выключен.");
  const known = await knownPlaces();
  const results = await Promise.all(EXAMPLES.map(async (e) => ({ name: e.name, error: await e.run(known).catch((x) => String((x as Error).message).slice(0, 200)) })));
  await setSetting("aiSelftest", JSON.stringify({ at: new Date().toISOString(), results }));
  back(lang, `Примеры: верно ${results.filter((r) => !r.error).length} из ${results.length}.`);
}
