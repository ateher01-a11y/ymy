import "server-only";
/**
 * The one door to the language model for checks of data. Providers that serve Russian companies: Yandex AI Studio
 * (YANDEX_AI_KEY + YANDEX_AI_FOLDER) or any service with an OpenAI-compatible address (AI_BASE_URL + AI_API_KEY + AI_MODEL),
 * for example Cloud.ru with GigaChat, or a model on an own server. Every call is counted against the monthly budget first.
 */
import OpenAI from "openai";
import { z } from "zod/v4";
import { dbAll as db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/settings";
import { telegram } from "@/lib/support";
import { SCHEMAS, systemPrompt, type Answer, type Task } from "./prompts";

export type AiLimits = { enabled: boolean; model: string; monthlyUsd: number; rules: string };
export const AI_DEFAULTS: AiLimits = { enabled: true, model: "", monthlyUsd: 10, rules: "" };
export async function getAiLimits(): Promise<AiLimits> {
  try {
    const v = JSON.parse((await getSetting("aiLimits")) || "{}") as Partial<AiLimits>;
    return { ...AI_DEFAULTS, ...(v && typeof v === "object" ? v : {}) };
  } catch {
    return { ...AI_DEFAULTS };
  }
}

/** Dollars per million tokens with Russian VAT, input and output (aistudio.yandex.ru pricing, December 2026). */
export const YANDEX_MODELS: Record<string, [number, number]> = {
  "qwen4-35b-a3b": [1, 3], "deepseek-v4.1-flash": [3, 5], "yandexgpt-5.1": [8, 8], "aliceai-llm": [5, 12],
};
const MAX_OUT = 16_000;

type Provider = { name: string; model: string; price: [number, number]; client: () => OpenAI; uri: string };
export function provider(chosen = ""): Provider | null {
  const env = process.env;
  if (env.YANDEX_AI_KEY && env.YANDEX_AI_FOLDER) {
    const model = chosen in YANDEX_MODELS ? chosen : "qwen4-35b-a3b";
    // Prompts and price lists are not kept by the provider.
    return { name: "Yandex AI Studio", model, price: YANDEX_MODELS[model], uri: `gpt://${env.YANDEX_AI_FOLDER}/${model}`, client: () => new OpenAI({ apiKey: env.YANDEX_AI_KEY, project: env.YANDEX_AI_FOLDER, organization: null, baseURL: env.YANDEX_AI_URL || "https://ai.api.cloud.yandex.net/v1", defaultHeaders: { "x-data-logging-enabled": "false" }, timeout: 120_000, maxRetries: 1 }) };
  }
  if (env.AI_BASE_URL && env.AI_API_KEY && env.AI_MODEL) {
    const n = (v: string | undefined, d: number) => (v && Number(v) >= 0 ? Number(v) : d);
    return { name: new URL(env.AI_BASE_URL).host, model: env.AI_MODEL, price: [n(env.AI_PRICE_IN, 10), n(env.AI_PRICE_OUT, 30)], uri: env.AI_MODEL, client: () => new OpenAI({ apiKey: env.AI_API_KEY, organization: null, project: null, baseURL: env.AI_BASE_URL, timeout: 120_000, maxRetries: 1 }) };
  }
  return null;
}

/** Start of this month, Moscow time. */
const monthStart = () => { const m = new Date(Date.now() + 3 * 3600_000); return new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), 1) - 3 * 3600_000); };
export const aiSpend = async () => (await db.aiCall.aggregate({ where: { createdAt: { gte: monthStart() } }, _sum: { usd: true } }))._sum.usd ?? 0;

/** off: no key or switched off; budget: the month's money is spent. Both leave the task for later, they are not failures. */
export class AiUnavailable extends Error {
  constructor(public reason: "off" | "budget") { super(reason === "off" ? "ИИ не подключён или выключен" : "месячный лимит ИИ исчерпан"); }
}

const clean = (t: string) => {
  const s = t.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  return a >= 0 && b > a ? s.slice(a, b + 1) : s;
};
export const jsonSchemaOf = (task: Task) => { const { $schema: _s, ...rest } = z.toJSONSchema(SCHEMAS[task]) as Record<string, unknown>; void _s; return rest; };

/** One question to the model with an answer by the task's schema. A broken answer is asked for once more. */
export async function ask<T extends Task>(task: T, user: string): Promise<{ data: Answer<T>; model: string }> {
  const l = await getAiLimits();
  const p = l.enabled ? provider(l.model) : null;
  if (!p) throw new AiUnavailable("off");
  const client = p.client();
  const schema = jsonSchemaOf(task);
  let strict = true, note = "", last = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const system = systemPrompt(task, l.rules) + (strict ? "" : `\n\nСхема ответа (JSON Schema):\n${JSON.stringify(schema)}`);
    // Reserved at the highest cost before the call, so that parallel tasks can't overspend together. Russian text is about 2.5 characters a token.
    const reserve = (((system.length + user.length) / 2.5) * p.price[0] + MAX_OUT * p.price[1]) / 1e6;
    const { id } = await db.aiCall.create({ data: { task, model: p.model, usd: reserve } });
    if ((await aiSpend()) > l.monthlyUsd) {
      await db.aiCall.delete({ where: { id } });
      await budgetAlert(l.monthlyUsd);
      throw new AiUnavailable("budget");
    }
    try {
      const res = await client.chat.completions.create({
        model: p.uri, temperature: 0, max_tokens: MAX_OUT,
        messages: [{ role: "system", content: system }, { role: "user", content: user + note }],
        ...(strict ? { response_format: { type: "json_schema" as const, json_schema: { name: task.toLowerCase(), schema, strict: true } } } : {}),
      });
      const u = res.usage;
      if (u) await db.aiCall.update({ where: { id }, data: { usd: (u.prompt_tokens * p.price[0] + u.completion_tokens * p.price[1]) / 1e6, tokensIn: u.prompt_tokens, tokensOut: u.completion_tokens } });
      const c = res.choices[0];
      if (c?.finish_reason === "length") throw new Error("ответ ИИ не поместился: слишком много данных за один раз");
      try {
        return { data: SCHEMAS[task].parse(JSON.parse(clean(c?.message.content ?? ""))) as Answer<T>, model: p.model };
      } catch (e) {
        last = `ответ ИИ не по схеме: ${String((e as Error).message).slice(0, 200)}`;
        note = "\n\nПрошлый ответ не был правильным JSON по схеме. Верни только объект JSON по схеме.";
      }
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status && status !== 408) await db.aiCall.update({ where: { id }, data: { usd: 0 } }); // refused: not paid
      // Some models don't take a schema in the request: then it goes in the prompt.
      if (status === 400 && strict) { strict = false; last = String((e as Error).message).slice(0, 200); continue; }
      throw e;
    }
  }
  throw new Error(last || "нет ответа ИИ");
}

async function budgetAlert(limit: number) {
  const key = `month:${new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7)}:${limit}`;
  if ((await getSetting("aiAlert")) === key) return;
  await setSetting("aiAlert", key);
  await telegram(`⚠️ YMY: проверка данных с ИИ дошла до месячного лимита ($${limit}). Проверки кодом работают, задания для ИИ ждут. Лимит: Админка → ИИ-проверка данных.`);
}
