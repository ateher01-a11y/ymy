import "server-only";
/**
 * One tool-calling loop for both providers, so the account manager can run on ChatGPT (OPENAI_API_KEY) or Claude
 * (ANTHROPIC_API_KEY) and switch by a setting. Costs use the same price table as the site chat (src/lib/support.ts).
 */
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
import type { BetaContentBlockParam, BetaMessageParam, BetaTool, BetaToolResultBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { costOf } from "@/lib/support";

export type LlmTool = { name: string; description: string; schema: Record<string, unknown>; run: (input: unknown) => Promise<unknown> };
export type Turn = { role: "user" | "assistant"; content: string };
export type LlmResult = { text: string; cost: number; calls: string[] };

export const isOpenAI = (model: string) => /^(gpt|o\d|chatgpt)/i.test(model);

/** The admin's model if its provider has a key; else OpenAI when its key is set (Artem's choice), else Claude. */
export function pickModel(chosen: string): string | null {
  const a = !!process.env.ANTHROPIC_API_KEY;
  const o = !!process.env.OPENAI_API_KEY;
  if (chosen && (isOpenAI(chosen) ? o : a)) return chosen;
  if (o) return process.env.MANAGER_MODEL && isOpenAI(process.env.MANAGER_MODEL) ? process.env.MANAGER_MODEL : process.env.OPENAI_MODEL || "gpt-6-luna";
  if (a) return process.env.MANAGER_MODEL && !isOpenAI(process.env.MANAGER_MODEL) ? process.env.MANAGER_MODEL : "claude-haiku-5-5";
  return null;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : "error");

async function call(t: LlmTool | undefined, input: unknown) {
  if (!t) return { error: "no such tool" };
  try {
    return await t.run(input);
  } catch (e) {
    return { error: errText(e) };
  }
}

let openai: OpenAI | null = null;
let anthropic: Anthropic | null = null;

/** Runs the model with tools until it answers in text (at most `maxTurns` rounds). null = no answer. */
export async function runLlm(o: { model: string; system: string; turns: Turn[]; tools: LlmTool[]; maxTurns?: number }): Promise<LlmResult | null> {
  const byName = new Map(o.tools.map((t) => [t.name, t]));
  const calls: string[] = [];
  let cost = 0;
  const max = o.maxTurns ?? 8;
  if (!o.turns.length) return null;

  if (isOpenAI(o.model)) {
    openai ??= new OpenAI({ timeout: 60_000, maxRetries: 1 });
    const tools: ChatCompletionTool[] = o.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } }));
    const messages: ChatCompletionMessageParam[] = [{ role: "system", content: o.system }, ...o.turns];
    for (let i = 0; i < max; i++) {
      const res = await openai.chat.completions.create({ model: o.model, messages, tools, max_completion_tokens: 6000 });
      const u = res.usage;
      if (u) {
        const cached = u.prompt_tokens_details?.cached_tokens ?? 0;
        cost += costOf(o.model, { input_tokens: u.prompt_tokens - cached, cache_read_input_tokens: cached, output_tokens: u.completion_tokens });
      }
      const msg = res.choices[0]?.message;
      if (!msg) return null;
      const fc = (msg.tool_calls ?? []).filter((c) => c.type === "function");
      if (!fc.length) return { text: (msg.content ?? "").trim(), cost, calls };
      messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: fc });
      for (const c of fc) {
        let input: unknown = {};
        try {
          input = JSON.parse(c.function.arguments || "{}");
        } catch {
          input = {};
        }
        calls.push(c.function.name);
        const out = await call(byName.get(c.function.name), input);
        messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(out).slice(0, 30_000) });
      }
    }
    return { text: "", cost, calls };
  }

  anthropic ??= new Anthropic({ timeout: 60_000, maxRetries: 1 });
  const tools: BetaTool[] = o.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema as BetaTool["input_schema"] }));
  const messages: BetaMessageParam[] = [...o.turns];
  for (let i = 0; i < max; i++) {
    const res = await anthropic.beta.messages.create({
      model: o.model,
      max_tokens: 6000,
      system: [{ type: "text", text: o.system, cache_control: { type: "ephemeral" } }],
      tools,
      messages,
    });
    cost += costOf(res.model || o.model, res.usage);
    if (res.stop_reason === "refusal") return null;
    const uses = res.content.filter((b) => b.type === "tool_use") as { id: string; name: string; input: unknown }[];
    if (res.stop_reason !== "tool_use" || !uses.length) {
      const text = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
      return { text, cost, calls };
    }
    messages.push({ role: "assistant", content: res.content as BetaContentBlockParam[] });
    const results: BetaToolResultBlockParam[] = [];
    for (const u of uses) {
      calls.push(u.name);
      const out = await call(byName.get(u.name), u.input);
      results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out).slice(0, 30_000) });
    }
    messages.push({ role: "user", content: results });
  }
  return { text: "", cost, calls };
}

/** JSON Schema of a zod schema without the $schema key (both providers refuse it). */
export function jsonSchema(s: Record<string, unknown>) {
  const { $schema: _s, ...rest } = s;
  void _s;
  return rest;
}
