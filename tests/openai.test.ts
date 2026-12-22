/** ChatGPT on one key: what the site sends to the Responses API, checked against a local stand-in for OpenAI. */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { readWithModel } from "@/lib/agent/llm";
import { ask, provider } from "@/lib/ai/llm";
import { translate, translatorOn } from "@/lib/chat";
import { db } from "@/lib/db";
import { pickModel, runLlm } from "@/lib/manager/llm";
import { modelFor } from "@/lib/openai";
import { getSetting, setSetting } from "@/lib/settings";
import { BOT_DEFAULTS, aiErrorText, botModel, visitorMessage } from "@/lib/support";

type Body = { model: string; instructions: string; input: string | Record<string, unknown>[]; store: boolean; reasoning?: { effort: string }; tools?: { name: string; strict: boolean }[]; text?: { format: { strict: boolean } }; max_output_tokens: number; temperature?: number; max_tokens?: number };
let server: Server, seen: { url: string; body: Body }[] = [];
let answer: (b: Body, n: number) => unknown[] | number = () => [];
const KEYS = ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_MODEL", "OPENAI_BASE_URL", "SUPPORT_MODEL", "MANAGER_MODEL", "ASSISTANT_MODEL", "TRANSLATE_MODEL", "YANDEX_AI_KEY", "YANDEX_AI_FOLDER", "AI_BASE_URL", "AI_API_KEY", "AI_MODEL", "TELEGRAM_BOT_TOKEN"];
const say = (text: string) => ({ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] });
const think = { type: "reasoning", id: "r1", summary: [], encrypted_content: "secret" };
const fnCall = (name: string, args: unknown) => ({ type: "function_call", id: "f1", call_id: "c1", name, arguments: JSON.stringify(args), status: "completed" });

before(async () => {
  server = createServer((req, res) => {
    let s = "";
    req.on("data", (c) => (s += c)).on("end", () => {
      const body = JSON.parse(s) as Body;
      seen.push({ url: req.url!, body });
      const a = answer(body, seen.length);
      res.writeHead(typeof a === "number" ? a : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(typeof a === "number" ? { error: { message: "refused" } } : { id: "x", object: "response", status: "completed", error: null, model: body.model, output: a, usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 400 }, output_tokens: 100, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1100 } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
});
beforeEach(() => {
  seen = [];
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, { OPENAI_API_KEY: "test", OPENAI_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` });
});
after(async () => { server.close(); await db.$disconnect(); });

test("one key: every AI on the site gets a ChatGPT model, Claude stays as the other choice", () => {
  const l = { ...BOT_DEFAULTS, model: "" };
  assert.deepEqual([botModel(l), pickModel(""), provider()?.model, provider("gpt-6.1-terra")?.model, translatorOn()], ["gpt-6-luna", "gpt-6-luna", "gpt-6-luna", "gpt-6.1-terra", true]);
  assert.equal(botModel({ ...l, model: "claude-haiku-5-5" }), "gpt-6-luna");
  process.env.ANTHROPIC_API_KEY = "a";
  assert.equal(botModel({ ...l, model: "claude-haiku-5-5" }), "claude-haiku-5-5");
  process.env.MANAGER_MODEL = "claude-sonnet-5-5";
  assert.equal(pickModel(""), "gpt-6-luna");
  delete process.env.OPENAI_API_KEY;
  assert.deepEqual([pickModel(""), botModel(l), modelFor([], "claude-opus-5-5"), provider()], ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5", null]);
  delete process.env.ANTHROPIC_API_KEY;
  assert.deepEqual([botModel(l), pickModel(""), translatorOn()], [null, null, false]);
});

test("functions: called through Responses, reasoning goes back, nothing is stored", async () => {
  answer = (_, n) => (n === 1 ? [think, fnCall("price", { id: 7 })] : [say("Цена 100")]);
  const got: unknown[] = [];
  const r = await runLlm({ model: "gpt-6-luna", system: "S", turns: [{ role: "user", content: "Цена?" }], tools: [{ name: "price", description: "d", schema: { type: "object", properties: { id: { type: "number" } } }, run: async (i) => { got.push(i); return { usd: 100 }; } }] });
  assert.deepEqual([r?.text, r?.calls, got], ["Цена 100", ["price"], [{ id: 7 }]]);
  assert.ok(Math.abs(r!.cost - 2 * (600 * 0.1 + 400 * 0.01 + 100 * 0.5) / 1e6) < 1e-12);
  for (const { url, body } of seen) {
    assert.ok(url.endsWith("/responses"));
    assert.deepEqual([body.store, body.instructions, body.tools?.[0].strict, body.temperature, body.max_tokens], [false, "S", false, undefined, undefined]);
  }
  const back = seen[1].body.input as Record<string, unknown>[];
  assert.deepEqual(back.map((x) => x.type ?? x.role), ["user", "reasoning", "function_call", "function_call_output"]);
  assert.deepEqual([back[1].encrypted_content, back[3].call_id, back[3].output], ["secret", "c1", '{"usd":100}']);
});

test("site chat: the consultant uses a catalog tool and answers the visitor", async () => {
  answer = (_, n) => (n === 1 ? [fnCall("list_cities", {})] : [say("Везём в эти города.")]);
  const chat = await db.supportChat.create({ data: { lang: "ru" } });
  try {
    await visitorMessage(chat.id, `Куда доставляете ${chat.id}?`);
    const last = await db.supportMessage.findFirst({ where: { chatId: chat.id, role: "assistant" } });
    assert.equal(last?.text, "Везём в эти города.");
    assert.ok((last?.costUsd ?? 0) > 0);
    assert.ok(seen[0].body.tools!.some((t) => t.name === "handoff_to_manager"));

    answer = () => 401;
    await visitorMessage(chat.id, `Ещё вопрос ${chat.id}?`);
    assert.match(JSON.parse(await getSetting("botError")).error, /^ключ не подходит/);
    answer = () => [say("Снова здесь.")];
    await visitorMessage(chat.id, `И ещё ${chat.id}?`);
    assert.equal(await getSetting("botError"), "");
  } finally {
    await setSetting("botError", "");
    await db.supportAnswer.deleteMany({ where: { answer: "Снова здесь." } });
    await db.supportMessage.deleteMany({ where: { chatId: chat.id } });
    await db.supportChat.delete({ where: { id: chat.id } });
  }
});

test("a failed call is explained without the key", () => {
  assert.equal(aiErrorText({ status: 401, message: "Incorrect API key provided: sk-proj-ab**cd." }), "ключ не подходит (Incorrect API key provided: [ключ].)");
  assert.match(aiErrorText({ status: 429, code: "insufficient_quota", message: "x" }), /нет денег/);
  assert.match(aiErrorText(new Error("Request timed out.")), /не может соединиться/);
});

test("data check, request reading and translation on the same key; a refused schema goes into the prompt", async () => {
  const data = { summary: "ок", items: [] };
  answer = (b) => (b.text ? 400 : [say(JSON.stringify(data))]);
  const r = await ask("DATA", "строки");
  assert.deepEqual([r.data, r.model, seen.length], [data, "gpt-6-luna", 2]);
  assert.ok(seen[0].body.text?.format.strict && seen[1].body.instructions.includes("JSON Schema"));
  await db.aiCall.deleteMany({ where: { model: "gpt-6-luna" } });

  const read = { product: "арматура", quantity: 20, unit: "t", city: "Kazan", deadline: null };
  answer = () => [say(JSON.stringify(read))];
  assert.deepEqual(await readWithModel("20 тонн арматуры в Казань"), read);
  answer = () => [say("Hello")];
  assert.equal(await translate("Привет", "en"), "Hello");
  answer = () => 401;
  assert.equal(await translate("Привет", "en"), null);
});

test("an OpenAI address given to the data check alone is spoken to as OpenAI", () => {
  Object.assign(process.env, { AI_BASE_URL: "https://api.openai.com/v1", AI_API_KEY: "k", AI_MODEL: "gpt-6-luna" });
  assert.equal(provider()?.openai, true);
  process.env.AI_BASE_URL = "https://foundation-models.api.cloud.ru/v1";
  assert.equal(provider()?.openai, false);
});
