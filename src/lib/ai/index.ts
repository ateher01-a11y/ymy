import "server-only";
/**
 * The data assistant of the portal: checks new tariff editions, reads partners' price lists, explains changes of sources and
 * proposes repairs of readers. Order of trust: the model proposes, code checks, the operator approves in Admin → AI data check.
 */
import type { AiReview, Prisma } from "@prisma/client";
import { dbAll as db } from "@/lib/db";
import type { SourceChange } from "@/lib/open-sources";
import { FEEDS, brokenSpecial, isHeld, loadFeed, type Edition, type FeedHooks } from "@/lib/open-tariffs";
import { AGENT } from "@/lib/open-tariffs/net";
import { readPartnerRow } from "@/lib/partner-rates";
import { knownPlaces } from "@/lib/partner-rates-server";
import { getSetting, setSetting } from "@/lib/settings";
import { countryName } from "@/lib/money";
import { siteBase } from "@/lib/seo";
import { telegram } from "@/lib/support";
import { rateText } from "@/lib/tariff-rate";
import { AiUnavailable, getAiLimits, provider } from "./llm";
import { FEED_GUIDE } from "./prompts";
import { checkRates, explainChange, pickSamples, priceFields, proposeRepair, readPrices, type Evidence, type PriceDoc, type PriceRow, type RepairInput } from "./tasks";
import { decode, filePages, pageLinks } from "./text";

const json = (v: unknown) => JSON.parse(JSON.stringify(v).replace(/\\u0000/g, "")) as Prisma.InputJsonValue;
const errText = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 300);
const adminUrl = (id: string) => `${siteBase()}/ru/admin?tab=ai&review=${id}`;
const nameOf = (t: string) => FEED_GUIDE[t]?.name ?? t;
export const aiOn = async () => { const l = await getAiLimits(); return l.enabled && l.monthlyUsd > 0 && !!provider(l.model); };

async function add(r: { key: string; kind: string; subject: string; title: string; input: unknown } & Partial<Pick<AiReview, "status" | "attention" | "problems" | "model">> & { output?: unknown }) {
  const { input, output, ...rest } = r;
  const done = rest.status === "READY" ? { doneAt: new Date() } : {};
  return db.aiReview.upsert({ where: { key: r.key }, create: { ...rest, ...done, input: json(input), ...(output ? { output: json(output) } : {}) }, update: {} });
}

// ---------- tariff readers ----------

const KEEP_FILE = 25_000_000, KEEP_ALL = 60_000_000;
export async function feedRedirects(): Promise<Record<string, string>> {
  try { return JSON.parse((await getSetting("feedRedirects")) || "{}") as Record<string, string>; } catch { return {}; }
}

/** Watchers for one run of the loaders. What the readers download is kept in memory until the edition has been checked. */
export async function feedHooks(): Promise<FeedHooks> {
  const moved = await feedRedirects();
  const seen = new Map<string, Evidence[]>();
  return {
    net: (territory, net) => {
      const list: Evidence[] = [];
      let total = 0;
      seen.set(territory, list);
      const f = async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const url = String(input);
        const e: Evidence = { url, status: 0, type: "", bytes: null };
        list.push(e);
        const res = await net.fetch(moved[url] ?? url, init);
        e.status = res.status;
        e.type = res.headers.get("content-type") ?? "";
        // The reader takes the body as usual; a copy stays here. json() is not kept: only Norway's 45 MB file is read so.
        const body = res.arrayBuffer.bind(res);
        const read = async () => {
          const b = await body();
          if (b.byteLength <= KEEP_FILE && total + b.byteLength <= KEEP_ALL) { total += b.byteLength; e.bytes = new Uint8Array(b.slice(0)); }
          return b;
        };
        Object.defineProperties(res, { arrayBuffer: { value: read }, text: { value: async () => new TextDecoder().decode(await read()) } });
        return res;
      };
      return { fetch: f as typeof fetch };
    },
    check: (territory, e) => checkEdition(territory, e, seen.get(territory) ?? []),
    failed: async (territory, error, first) => {
      if (first) await telegram(`⚠️ YMY: не загрузился ${nameOf(territory)}: ${error.slice(0, 200)}. На сайте остаются прежние ставки. Подробнее: ${siteBase()}/ru/admin?tab=stats#open-sources`);
      // A closed door or a bad day of the site is not a matter for a repair.
      if (/^HTTP (?!404|410)|timeout|fetch failed|aborted|ECONN|ENOTFOUND/i.test(error) || !(await aiOn())) return;
      const day = new Date().toISOString().slice(0, 7);
      const key = `REPAIR:${territory}:${error.replace(/\d+/g, "#").slice(0, 120)}:${day}`;
      if (await db.aiReview.findUnique({ where: { key }, select: { id: true } })) return;
      await add({ key, kind: "REPAIR", subject: territory, title: `Загрузчик не работает: ${nameOf(territory)}`, input: await repairInput(territory, error, seen.get(territory) ?? []) });
    },
  };
}

const FAMILY_RU: Record<string, string> = { antidumping: "Антидемпинговые пошлины", countervailing: "Компенсационные пошлины", additional: "Дополнительные пошлины" };
export const familyName = (f: string) => FAMILY_RU[f] ?? (f.startsWith("mfn ") ? `Свои ставки, ${countryName(f.slice(4), "ru")}` : `Льготы, ${countryName(f.slice(5), "ru")}`);

type DataOutput = { hold: string | null; changed: number; common: number; top: { code: string; before: string; now: string }[]; samples: { n: number; code: string; rate: string; excerpt: string }[]; summary: string; items: unknown[]; proven: number[]; special?: { family: string; before: number; now: number; changed: number; broken: boolean }[] };

/** Why the edition must wait, or null. Without the model only the check by code works. */
async function checkEdition(territory: string, e: Edition, files: Evidence[]): Promise<string | null> {
  const key = `DATA:${territory}:${e.mark}`;
  const old = await db.aiReview.findUnique({ where: { key } });
  if (old?.status === "APPROVED") return null;
  if (old) return (old.output as DataOutput | null)?.hold ?? e.held;
  const special = e.special.map((f) => ({ ...f, broken: brokenSpecial(f) })), broken = special.filter((f) => f.broken);
  let hold = e.held && [e.held.includes("general rates") ? `изменились ${e.changes.length} из ${e.common} общих ставок` : "", ...broken.map((f) => `${familyName(f.family)}: было кодов ${f.before}, стало ${f.now}, другая ставка у ${f.changed}`)].filter(Boolean).join("; ");
  const samples: Awaited<ReturnType<typeof pickSamples>> = await pickSamples(e.leaves, e.changes, files, territory).catch(() => []);
  // Kazakhstan's own rates come from another list with a layout of its own.
  const kz = territory === "EAEU" && (e.first || special.some((f) => f.family === "mfn KZ")) ? (await pickSamples(e.leaves, [], files, "KZ", "KZ").catch(() => [])).map((x) => ({ ...x, n: x.n + 100 })) : [];
  let ai: Awaited<ReturnType<typeof checkRates>> | null = null;
  const problems: string[] = [];
  if (samples.length) {
    try {
      ai = await checkRates(territory, samples);
      problems.push(...ai.problems);
      const own = kz.length ? await checkRates("KZ", kz) : null;
      if (own?.bad) hold = [hold, `ИИ нашёл в перечне Казахстана другие ставки: ${own.proven.length} из ${kz.length} проверенных кодов`].filter(Boolean).join("; ");
      if (ai.bad) hold = [hold, `ИИ нашёл в источнике другие ставки: ${ai.proven.length} из ${samples.length} проверенных кодов`].filter(Boolean).join("; ");
      if (own) {
        problems.push(...own.problems.map((p) => `Казахстан: ${p}`));
        ai = { ...ai, data: { summary: [ai.data.summary, own.data.summary && `Казахстан: ${own.data.summary}`].filter(Boolean).join(" "), items: [...ai.data.items, ...own.data.items] }, proven: [...ai.proven, ...own.proven] };
        samples.push(...kz);
      }
    } catch (x) {
      problems.push(`ИИ не проверил: ${errText(x)}`);
    }
  } else problems.push("не нашлось строк источника для сверки, работала только проверка кодом");
  const size = (r: Edition["changes"][number]) => Math.abs(r.now.pct - r.before.pct);
  const output: DataOutput = {
    hold, changed: e.changes.length, common: e.common,
    top: [...e.changes].sort((a, b) => size(b) - size(a)).slice(0, 30).map((c) => ({ code: c.code, before: rateText(c.before), now: rateText(c.now) })),
    samples: samples.map(({ n, code, rate, excerpt }) => ({ n, code, rate, excerpt })), summary: ai?.data.summary ?? "", items: ai?.data.items ?? [], proven: ai?.proven ?? [], special: special.sort((a, b) => Number(b.broken) - Number(a.broken)).slice(0, 60),
  };
  const r = await add({ key, kind: "DATA", subject: territory, title: `${e.first ? "Первая загрузка" : "Новая редакция"}: ${nameOf(territory)}`, input: { version: e.version, mark: e.mark, lines: e.leaves.length }, output, problems, model: ai?.model ?? null, status: "READY", attention: !!hold });
  if (hold) await telegram(`🔎 YMY: ${nameOf(territory)}, новая редакция ждёт вашего решения: ${hold}. Пока действуют прежние ставки.\n${adminUrl(r.id)}`);
  return hold;
}

const TARIFF_WORDS = /tarif|duty|duties|тариф|пошлин|етт|ithalat|vergi|toll|avgift|camex|anexo|schedule|customs|关税|xlsx?|\.zip|\.pdf|\.json/i;
async function repairInput(territory: string, error: string, files: Evidence[]): Promise<RepairInput> {
  const page = FEEDS[territory].page, host = new URL(page).host;
  const links = new Map<string, string>();
  const take = (html: string, base: string) => { for (const l of pageLinks(html, base)) if (new URL(l.url).host === host) links.set(l.url, l.text); };
  // The page itself, the section above it and the site's first page: the new address is usually linked from one of them.
  const up = new URL(".", page.replace(/\/$/, "")).href;
  for (const url of [...new Set([page, up, new URL("/", page).href])]) {
    try {
      const res = await fetch(url, { cache: "no-store", headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(20_000) });
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (res.ok && bytes.length < 5_000_000) take(decode(bytes, res.headers.get("content-type") ?? ""), res.url || url);
    } catch { /* this page is closed too */ }
  }
  const heads: RepairInput["heads"] = [];
  for (const f of files.filter((x) => x.bytes && x.status === 200).slice(-3)) {
    const p = await filePages(f.bytes!, "файл", f.type, 2).catch(() => []);
    if (p[0]) heads.push({ url: f.url, text: p[0].lines.slice(0, 15).map((l) => l.slice(0, 400)).join("\n") });
  }
  const bad = files.filter((f) => f.status !== 200), good = files.filter((f) => f.status === 200);
  return {
    territory, error, page, heads,
    requests: [...bad.slice(-10), ...good.slice(-5)].map(({ url, status }) => ({ url, status })),
    links: [...links].map(([url, text]) => ({ url, text })).sort((a, b) => Number(TARIFF_WORDS.test(b.url + b.text)) - Number(TARIFF_WORDS.test(a.url + a.text))).slice(0, 120),
  };
}

// ---------- pages of the registry ----------

const CORE = ["duty", "antidumping", "freight", "fees"];
const PER_DAY = 10, PER_DAY_OTHER = 3; // a page a day costs little, all pages of the registry would eat the budget
export async function sourceChanged(c: SourceChange) {
  if (!(await aiOn())) return;
  const core = c.topics.some((t) => CORE.includes(t));
  const day = new Date().toISOString().slice(0, 10);
  const prefix = `CHANGE:${core ? "1" : "2"}:${day}:`;
  if ((await db.aiReview.count({ where: { key: { startsWith: prefix } } })) >= (core ? PER_DAY : PER_DAY_OTHER)) return;
  await add({ key: prefix + c.url, kind: "CHANGE", subject: c.url, title: c.name, input: { ...c, added: c.added.slice(0, 300), removed: c.removed.slice(0, 300) } });
}

// ---------- price lists ----------

export async function addPriceList(o: PriceDoc & { partner: string; file: string; url?: string }) {
  return add({ key: `PRICES:${Date.now()}:${o.partner.slice(0, 60)}:${o.file.slice(0, 80)}`, kind: "PRICES", subject: o.partner, title: `${o.partner}: ${o.file}`, input: o });
}

// ---------- the queue ----------

/** Tasks that wait for the model, one after another within the time given. */
export async function runQueue(budgetMs = 60_000, only?: string) {
  const until = Date.now() + budgetMs, out = { done: 0, failed: 0, attention: 0 };
  // A task left running by a restart of the site goes back to the queue.
  await db.aiReview.updateMany({ where: { status: "RUNNING", startedAt: { lt: new Date(Date.now() - 30 * 60_000) } }, data: { status: "QUEUED" } });
  if (!(await aiOn())) return { ...out, off: true };
  const tasks = await db.aiReview.findMany({ where: { status: "QUEUED", ...(only ? { id: only } : {}) }, orderBy: [{ kind: "desc" }, { createdAt: "asc" }], take: 50, select: { id: true } });
  for (const { id } of tasks) {
    if (Date.now() > until) break;
    const mine = await db.aiReview.updateMany({ where: { id, status: "QUEUED" }, data: { status: "RUNNING", startedAt: new Date(), tries: { increment: 1 } } });
    if (!mine.count) continue;
    const r = await db.aiReview.findUniqueOrThrow({ where: { id } });
    try {
      const x = r.kind === "PRICES" ? await readPrices(r.input as unknown as PriceDoc, await knownPlaces())
        : r.kind === "REPAIR" ? await proposeRepair(r.input as unknown as RepairInput)
        : await explainChange(r.input as unknown as SourceChange);
      const attention = r.kind !== "CHANGE" || (x.output as { importance?: string }).importance === "important";
      await db.aiReview.update({ where: { id }, data: { status: "READY", attention, output: json(x.output), problems: x.problems, model: x.model, error: null, doneAt: new Date() } });
      out.done++;
      if (attention) out.attention++;
      if (attention && r.kind !== "PRICES") await telegram(`${r.kind === "REPAIR" ? "🛠" : "🔎"} YMY: ${r.title}\n${(x.output as { summary: string }).summary.slice(0, 600)}\n${adminUrl(id)}`);
    } catch (e) {
      if (e instanceof AiUnavailable) {
        await db.aiReview.update({ where: { id }, data: { status: "QUEUED", tries: r.tries - 1, error: e.message } });
        break;
      }
      const last = r.tries >= 3 || r.kind === "PRICES"; // the operator is waiting for a price list: show the error at once
      await db.aiReview.update({ where: { id }, data: { status: last ? "FAILED" : "QUEUED", error: errText(e), attention: last, doneAt: last ? new Date() : null } });
      out.failed++;
    }
  }
  return out;
}

// ---------- the operator's decision ----------

const take = (id: string, status: string, by: string) => db.aiReview.updateMany({ where: { id, status: "READY" }, data: { status, attention: false, decidedAt: new Date(), decidedBy: by } });
const reopen = (r: AiReview, problem: string) => db.aiReview.update({ where: { id: r.id }, data: { status: "READY", attention: true, decidedAt: null, decidedBy: null, problems: [...r.problems.slice(-9), problem] } });

export async function dismiss(id: string, by: string) {
  const r = await db.aiReview.findUnique({ where: { id } });
  if (!r) return "Запись не найдена.";
  await db.aiReview.updateMany({ where: { id, status: { in: ["READY", "FAILED", "QUEUED"] } }, data: { status: "REJECTED", attention: false, decidedAt: new Date(), decidedBy: by } });
  return r.kind === "DATA" && (r.output as DataOutput | null)?.hold ? "Редакция отклонена. Работают прежние ставки." : "Убрано из списка.";
}

export async function approve(id: string, by: string, o: { rows?: number[]; replace?: boolean } = {}): Promise<string> {
  const r = await db.aiReview.findUnique({ where: { id } });
  if (!r || r.status !== "READY") return "Эта запись уже обработана.";
  if (r.kind === "PRICES") return approvePrices(r, by, o.rows ?? [], !!o.replace);
  if (r.kind === "DATA") {
    if (!(r.output as DataOutput).hold) return dismiss(id, by);
    if (!(await take(id, "APPROVED", by)).count) return "Эта запись уже обработана.";
    const res = await loadFeed(db, r.subject, undefined, await feedHooks(), (r.input as { mark: string }).mark);
    if (!("error" in res)) return `Загружено: ${nameOf(r.subject)}, строк ${res.lines}.`;
    if (isHeld(res.error)) return "Источник за это время снова изменился: новая редакция ждёт отдельного решения.";
    await reopen(r, `загрузка не удалась: ${res.error}`);
    return `Загрузить не удалось: ${res.error}`;
  }
  if (r.kind === "REPAIR") {
    const x = r.output as { cause: string; oldUrl: string; newUrl: string };
    if (x.cause !== "moved" || r.problems.length) return "Эту починку нельзя применить автоматически.";
    if (!(await take(id, "APPROVED", by)).count) return "Эта запись уже обработана.";
    const before = await feedRedirects();
    await setSetting("feedRedirects", JSON.stringify({ ...before, [x.oldUrl]: x.newUrl }));
    const res = await loadFeed(db, r.subject, undefined, await feedHooks());
    if (!("error" in res)) return `Починка помогла: ${nameOf(r.subject)}, строк ${res.lines}.`;
    if (isHeld(res.error)) return "Файл по новому адресу прочитан, но ставок изменилось много: редакция ждёт отдельного решения.";
    await setSetting("feedRedirects", JSON.stringify(before));
    await reopen(r, `новый адрес не помог, он убран: ${res.error}`);
    return `Новый адрес не помог, он убран: ${res.error}`;
  }
  return dismiss(id, by);
}

async function approvePrices(r: AiReview, by: string, picked: number[], replace: boolean): Promise<string> {
  const doc = r.input as unknown as PriceDoc & { partner: string; file: string };
  const known = await knownPlaces();
  const all = (r.output as unknown as { rows: PriceRow[] }).rows;
  // Lines refused by the checks can't be approved, even with a forged form.
  const rows = [...new Set(picked)].map((i) => all[i]).filter((x) => x && !x.bad.length).map((x) => readPartnerRow(priceFields(x, doc.country, doc.city), known)).filter((x) => typeof x !== "string");
  if (!rows.length) return "Не выбрано ни одной цены, прошедшей проверку.";
  const n = await db.$transaction(async (tx) => {
    const mine = await tx.aiReview.updateMany({ where: { id: r.id, status: "READY" }, data: { status: "APPROVED", attention: false, decidedAt: new Date(), decidedBy: by } });
    if (!mine.count) return 0;
    // The calculation takes the lowest price: an old one left beside the new one would win.
    if (replace) for (const x of rows) await tx.partnerRate.deleteMany({ where: { companyId: null, partnerName: doc.partner, kind: x.kind, country: x.country, cityId: x.cityId, unit: x.unit, hsPrefix: x.hsPrefix } });
    return (await tx.partnerRate.createMany({ data: rows.map((x) => ({ ...x, partnerName: doc.partner, status: "APPROVED" })) })).count;
  });
  return n ? `Добавлено цен: ${n}. Они уже участвуют в расчёте.` : "Эта запись уже обработана.";
}
