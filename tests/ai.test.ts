/** The data assistant with a stand-in for the model: what code lets through and what waits for the operator. */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { addPriceList, approve, dismiss, feedHooks, feedRedirects, runQueue, sourceChanged } from "@/lib/ai";
import { aiSpend } from "@/lib/ai/llm";
import { chunks } from "@/lib/ai/tasks";
import { filePages, textDiff, withoutContacts } from "@/lib/ai/text";
import { checkRepair, numbersIn, quoted } from "@/lib/ai/verify";
import { sourceDiff } from "@/lib/open-sources";
import { FEEDS, brokenSpecial, compareLeaves, compareSpecial, isHeld, loadFeed } from "@/lib/open-tariffs";
import { setSetting } from "@/lib/settings";
import type { Leaf } from "@/lib/tariff-live";
import { db, uid } from "./helpers";

type Body = { response_format?: unknown; messages: { role: string; content: string }[] };
let server: Server, answer: (b: Body) => unknown = () => ({}), seen: Body[] = [];
const T = "BR", original = { ...FEEDS[T] };

before(async () => {
  server = createServer((req, res) => {
    let s = "";
    req.on("data", (c) => (s += c)).on("end", () => {
      const b = JSON.parse(s) as Body;
      seen.push(b);
      const a = answer(b);
      const refused = typeof a === "number";
      res.writeHead(refused ? a : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(refused ? { error: { message: "refused" } } : { id: "x", object: "chat.completion", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: typeof a === "string" ? a : JSON.stringify(a) } }], usage: { prompt_tokens: 1000, completion_tokens: 1000, total_tokens: 2000 } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  delete process.env.YANDEX_AI_KEY;
  delete process.env.TELEGRAM_BOT_TOKEN;
  Object.assign(process.env, { AI_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, AI_API_KEY: "test", AI_MODEL: "mock", AI_PRICE_IN: "1", AI_PRICE_OUT: "3" });
  for (const [quote, perUsd] of [["USD", 1], ["RUB", 90]] as const) await db.currencyRate.upsert({ where: { quote }, create: { quote, perUsd }, update: { perUsd } });
});
beforeEach(async () => {
  seen = [];
  await Promise.all([db.aiReview.deleteMany(), db.aiCall.deleteMany(), db.tariffFeed.deleteMany({ where: { territory: T } }), db.tariffMeasure.deleteMany({ where: { territory: T } }), setSetting("feedRedirects", ""), setSetting("aiLimits", "")]);
});
after(async () => { FEEDS[T] = original; server.close(); await db.$disconnect(); });

// ---------- checks by code ----------

test("numbers and quotes: thousands with spaces, decimal commas, neighbours in a table", () => {
  const n = numbersIn("1 | Выгрузка | 24 500,00 | 36 800,00");
  assert.ok(n.has(24500) && n.has(36800) && !n.has(2450036800));
  assert.ok(numbersIn("4,5 %").has(4.5));
  assert.ok(quoted("Выгрузка  24 500,00", "1 | выгрузка | 24\u00a0500,00 |"));
  assert.ok(!quoted("Выгрузка 24 600,00", "1 | выгрузка | 24 500,00"));
});

test("contacts are cut out, prices stay", () => {
  assert.equal(withoutContacts("Иван, ivan@port.ru, +7 (812) 123-45-67, 24 000 28 000"), "Иван, [почта], [телефон], 24 000 28 000");
});

test("a long price list is read in parts without losing lines", () => {
  const pages = Array.from({ length: 5 }, (_, p) => ({ name: `стр. ${p}`, lines: Array.from({ length: 30 }, (_, i) => `p${p}l${i} ${"x".repeat(60)}`) }));
  const parts = chunks(pages, 3000);
  assert.ok(parts.length > 3 && parts.every((c) => c.length < 3300));
  for (const p of pages) for (const l of p.lines) assert.equal(parts.filter((c) => c.includes(`${l}\n`)).length, 1);
});

test("pages: a changed rate is a change, a changed date is not", async () => {
  const [p] = await filePages(Buffer.from("<html><body><table><tr><td>7208</td><td>10%</td></tr></table><p>Today 21</p></body></html>"), "x");
  assert.deepEqual(p.lines, ["7208 | 10%", "Today 21"]);
  assert.equal(sourceDiff("Rate | 10%\nToday 21", "Rate | 10%\nToday 22", false), null);
  assert.deepEqual(sourceDiff("Rate | 10%\nToday 21", "Rate | 15%\nToday 21", false)?.added, ["Rate | 15%"]);
  assert.deepEqual(textDiff("a\nb", "b\nc"), { added: ["c"], removed: ["a"] });
});

test("repair: only an address linked from the same site", () => {
  const known = { requests: ["https://a.org/old"], links: ["https://a.org/new", "https://evil.org/new", "http://a.org/plain"], page: "https://a.org/" };
  const check = (newUrl: string, oldUrl = "https://a.org/old") => checkRepair({ cause: "moved", oldUrl, newUrl }, known).length;
  assert.equal(check("https://a.org/new"), 0);
  for (const u of ["https://evil.org/new", "http://a.org/plain", "https://a.org/invented", "nonsense"]) assert.ok(check(u) > 0, u);
  assert.ok(check("https://a.org/new", "https://a.org/other") > 0);
});

test("Kazakhstan's own rates do not count as a change of the general rate", () => {
  const a: Leaf[] = [{ code: "7208100000", m: [{ k: "mfn", o: ["*"], r: { pct: 5 } }] }];
  assert.equal(compareLeaves(a, [{ code: "7208100000", m: [{ k: "mfn", o: ["*"], i: ["KZ"], r: { pct: 0 } }, ...a[0].m] }]).changes.length, 0);
});

test("special rates: a vanished list and a spread duty are held, yearly steps and a first load are not", () => {
  const line = (i: number, m: Leaf["m"]): Leaf => ({ code: String(7200000000 + i), m });
  const many = (n: number, m: (i: number) => Leaf["m"]) => Array.from({ length: n }, (_, i) => line(i, m(i)));
  const kz = (pct: number): Leaf["m"] => [{ k: "mfn", o: ["*"], i: ["KZ"], r: { pct } }];
  const pref = (pct: number): Leaf["m"] => [{ k: "pref", o: ["AE"], r: { pct } }];
  const ad = (pct: number): Leaf["m"] => [{ k: "antidumping", o: ["CN"], r: { pct } }];
  const held = (a: Leaf[], b: Leaf[]) => compareSpecial(a, b).filter(brokenSpecial).map((f) => f.family);
  assert.deepEqual(held([], many(3900, () => kz(5))), []);
  assert.deepEqual(held(many(3900, () => kz(5)), many(1000, () => kz(5))), ["mfn KZ"]);
  assert.deepEqual(held(many(3900, () => kz(5)), many(3900, (i) => kz(i % 4 ? 5 : 7))), ["mfn KZ"]);
  assert.deepEqual(held(many(3900, () => kz(5)), many(3900, (i) => kz(i % 20 ? 5 : 7))), []);
  assert.deepEqual(held(many(3000, () => pref(5)), many(3000, () => pref(4))), []);
  assert.deepEqual(held(many(3000, () => pref(5)), many(3000, () => [])), ["pref AE"]);
  assert.deepEqual(held(many(150, () => ad(20)), many(2000, () => ad(20))), ["antidumping"]);
  assert.deepEqual(held(many(150, () => ad(20)), many(170, () => ad(25))), []);
});

// ---------- tariff editions ----------

/** 97 chapters of 50 codes; `mfn` is what the reader takes, `line` is what the file says. */
const codes = Array.from({ length: 97 * 50 }, (_, i) => `${String(Math.floor(i / 50) + 1).padStart(2, "0")}${String(100000 + (i % 50) * 100)}`);
const edition = (rate: (i: number) => number): Leaf[] => codes.map((code, i) => ({ code, m: [{ k: "mfn", o: ["*"], r: { pct: rate(i) } }] }));
const PAGE = "https://customs.example/tariff.csv";
function feed(leaves: Leaf[], fileRate: (i: number) => number, url = PAGE) {
  FEEDS[T] = { ...original, page: "https://customs.example/", load: async (net) => {
    const res = await net.fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    await res.text();
    return { version: "v", leaves };
  } };
  const csv = ["CODE | MFN | GT", ...codes.map((c, i) => `${c} | ${fileRate(i)}% | 35%`)].join("\n");
  return { fetch: (async (u: string) => (u === PAGE ? new Response(csv, { headers: { "content-type": "text/plain" } }) : new Response("no", { status: 404 }))) as unknown as typeof fetch };
}
const inUse = async (i: number) => ((await db.tariffMeasure.findUnique({ where: { territory_hs: { territory: T, hs: codes[i].slice(0, 6) } } }))?.leaves as unknown as Leaf[] | undefined)?.find((l) => l.code === codes[i])?.m[0].r.pct;
/** A model that compares honestly: the second column of the line with the code. */
const honest = (b: Body) => {
  const items = [...b.messages[1].content.matchAll(/n=(\d+) код (\d+); read: ([\d.]+)%[\s\S]*?<source>([\s\S]*?)<\/source>/g)].map(([, n, code, read, text]) => {
    const line = text.split("\n").find((l) => l.startsWith(code))!;
    const real = line.split(" | ")[1];
    return { n: Number(n), verdict: real === `${read}%` ? "match" : "mismatch", sourceRate: real, quote: line, why: "" };
  });
  return { summary: "", items };
};

test("tariff: a right edition is loaded, swapped columns wait for the operator", async () => {
  answer = honest;
  const rate = (i: number) => i % 20;
  let r = await loadFeed(db, T, feed(edition(rate), rate), await feedHooks());
  assert.ok(!("error" in r), JSON.stringify(r));
  assert.equal(seen.length, 1);
  assert.equal(await inUse(7), 7);

  const net = feed(edition(() => 35), rate);
  r = await loadFeed(db, T, net, await feedHooks());
  assert.ok(isHeld((r as { error?: string }).error));
  assert.equal(await inUse(7), 7);
  const review = await db.aiReview.findFirstOrThrow({ where: { kind: "DATA", attention: true } });
  assert.equal((review.output as { proven: number[] }).proven.length, 15);

  // The next day: the same edition is neither loaded nor paid for again.
  const calls = seen.length;
  assert.ok(isHeld((await loadFeed(db, T, net, await feedHooks()) as { error?: string }).error));
  assert.equal(seen.length, calls);
  await dismiss(review.id, "me");
  assert.ok(isHeld((await loadFeed(db, T, net, await feedHooks()) as { error?: string }).error));
  assert.equal(await inUse(7), 7);
});

test("tariff: a few wrong rates pass the check by code, the model's proof stops them", async () => {
  answer = honest;
  const rate = (i: number) => i % 20;
  await loadFeed(db, T, feed(edition(rate), rate), await feedHooks());
  const few = edition((i) => (i % 50 === 0 ? 77 : rate(i))); // 2% of the codes
  const r = await loadFeed(db, T, feed(few, rate), await feedHooks());
  assert.ok(isHeld((r as { error?: string }).error));
  assert.equal(await inUse(50), 10);
});

test("tariff: the model's claim without proof stops nothing", async () => {
  const rate = (i: number) => i % 20;
  answer = honest;
  await loadFeed(db, T, feed(edition(rate), rate), await feedHooks());
  const next = (i: number) => (i % 50 === 0 ? 12 : rate(i));
  answer = () => ({ summary: "всё плохо", items: Array.from({ length: 15 }, (_, i) => ({ n: i + 1, verdict: "mismatch", sourceRate: "99%", quote: "99%", why: "" })) });
  const r = await loadFeed(db, T, feed(edition(next), next), await feedHooks());
  assert.ok(!("error" in r));
  assert.equal(await inUse(50), 12);
});

test("tariff: without a key the check by code holds a great change, the approval loads it", async () => {
  await setSetting("aiLimits", JSON.stringify({ enabled: false }));
  const rate = (i: number) => i % 20, reform = (i: number) => (i % 20) + 1;
  await loadFeed(db, T, feed(edition(rate), rate), await feedHooks());
  const net = feed(edition(reform), reform);
  await loadFeed(db, T, net, await feedHooks());
  assert.equal(seen.length, 0);
  assert.equal(await inUse(7), 7);
  const review = await db.aiReview.findFirstOrThrow({ where: { kind: "DATA", attention: true } });
  const real = globalThis.fetch;
  globalThis.fetch = net.fetch;
  try { assert.match(await approve(review.id, "me"), /^Загружено/); } finally { globalThis.fetch = real; }
  assert.equal(await inUse(7), 8);
  assert.match(await approve(review.id, "me"), /уже обработана/);
});

test("repair: the moved file is found, approved and used from then on", async () => {
  const rate = (i: number) => i % 20, old = "https://customs.example/old.csv";
  const net = feed(edition(rate), rate, old);
  const site = (async (u: string, init?: RequestInit) => (/customs\.example/.test(String(u)) ? (String(u) === "https://customs.example/" ? new Response(`<html><body><a href="/tariff.csv">Tariff 2027</a></body></html>`, { headers: { "content-type": "text/html" } }) : net.fetch(u)) : real(u, init))) as typeof fetch;
  const real = globalThis.fetch;
  globalThis.fetch = site;
  try {
    await loadFeed(db, T, net, await feedHooks());
    const task = await db.aiReview.findFirstOrThrow({ where: { kind: "REPAIR" } });
    answer = (b) => (/7208|n=1 /.test(b.messages[1].content) && !/Ошибка/.test(b.messages[1].content) ? honest(b) : { cause: "moved", summary: "Файл переехал", oldUrl: old, newUrl: PAGE, columns: [], devTask: "", quotes: [PAGE] });
    await runQueue(30_000);
    const r = await db.aiReview.findUniqueOrThrow({ where: { id: task.id } });
    assert.equal(r.status, "READY", r.error ?? "");
    assert.deepEqual(r.problems, []);
    assert.deepEqual(await feedRedirects(), {});
    assert.match(await approve(r.id, "me"), /Починка помогла/);
    assert.deepEqual(await feedRedirects(), { [old]: PAGE });
    assert.equal(await inUse(7), 7);
  } finally { globalThis.fetch = real; }
});

// ---------- price lists ----------

const priceLine = (o: object) => ({ kind: "PORT_HANDLING", city: "", unit: "TEU", price: "24500", currency: "RUB", minPrice: "", hsPrefix: "", validUntil: "", vat: "excluded", name: "Выгрузка", quote: "Выгрузка контейнера, импорт | 24 500,00", ...o });
test("price list: only proven prices can be approved, old ones of the partner are replaced", async () => {
  const partner = `Порт ${uid()}`;
  await db.partnerRate.create({ data: { partnerName: partner, kind: "PORT_HANDLING", country: "RU", cityId: null, unit: "TEU", price: 20000, currency: "RUB", status: "APPROVED" } });
  answer = () => ({ rows: [priceLine({}), priceLine({ price: "1", quote: "Выгрузка 1 рубль" }), priceLine({ kind: "PORT_STORAGE", unit: "TEU_DAY", price: "1530", quote: "Хранение в сутки | 1 350,00" }), priceLine({ kind: "BROKER", price: "18000", quote: "Декларация | 18 000" })], skipped: [{ name: "40 футов", reason: "нужен 20 футов" }] });
  const r = await addPriceList({ partner, country: "RU", city: "", file: "tarif.pdf", pages: [{ name: "стр. 1", lines: ["Цены в рублях", "Выгрузка контейнера, импорт | 24 500,00", "Хранение в сутки | 1 350,00", "Декларация | 18 000", "Почта a@b.ru"] }] });
  await runQueue(30_000);
  assert.ok(!JSON.stringify(seen).includes("a@b.ru"));
  const rows = ((await db.aiReview.findUniqueOrThrow({ where: { id: r.id } })).output as { rows: { bad: string[] }[] }).rows;
  assert.deepEqual(rows.map((x) => x.bad.length > 0), [false, true, true, true]);
  assert.equal(await db.partnerRate.count({ where: { partnerName: partner } }), 1);
  assert.match(await approve(r.id, "me", { rows: [0, 0, 1, 2, 3, 99], replace: true }), /Добавлено цен: 1/);
  assert.deepEqual((await db.partnerRate.findMany({ where: { partnerName: partner } })).map((x) => [Number(x.price), x.status]), [[24500, "APPROVED"]]);
  assert.match(await approve(r.id, "me", { rows: [0] }), /уже обработана/);
});

// ---------- the model and the money ----------

const change = (url: string) => ({ url, name: "Таможня", country: "TR", topics: ["duty"], level: "NATIONAL", added: ["Duty 15%"], removed: ["Duty 10%"] });
const explained = { summary: "Было 10%, стало 15%", importance: "important", effectiveFrom: "", action: "", quotes: ["Duty 15%"], links: [] };

test("a page's change: explained once, a claim without a quote is marked", async () => {
  answer = () => ({ ...explained, quotes: ["Duty 20%"] });
  await sourceChanged(change("https://x.org/1"));
  await sourceChanged(change("https://x.org/1"));
  await runQueue(30_000);
  const [r, ...more] = await db.aiReview.findMany({ where: { kind: "CHANGE" } });
  assert.equal(more.length, 0);
  assert.ok(r.attention && r.problems.length === 1);
});

test("a model without schemas gets the schema in the prompt; a broken answer is asked for again", async () => {
  answer = (b) => (b.response_format ? 400 : seen.length === 2 ? "Вот ответ: не JSON" : `<think>{}</think>\`\`\`json\n${JSON.stringify(explained)}\n\`\`\``);
  await sourceChanged(change("https://x.org/2"));
  assert.equal((await runQueue(30_000)).done, 1);
  assert.equal(seen.length, 3);
  assert.match(seen[2].messages[0].content, /JSON Schema/);
});

test("the monthly limit: no call is made over it, the task waits", async () => {
  answer = () => explained;
  await setSetting("aiLimits", JSON.stringify({ monthlyUsd: 0.06 }));
  for (const i of [1, 2, 3, 4, 5]) await sourceChanged(change(`https://x.org/b${i}`));
  await runQueue(30_000);
  assert.ok((await aiSpend()) <= 0.06);
  assert.ok(seen.length < 5 && seen.length > 0);
  assert.equal(await db.aiReview.count({ where: { status: "QUEUED" } }), 5 - seen.length);
});
