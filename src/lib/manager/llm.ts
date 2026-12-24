import "server-only";
/**
 * One tool-calling loop for both providers, so the account manager can run on ChatGPT (OPENAI_API_KEY) or Claude
 * (ANTHROPIC_API_KEY) and switch by a setting. Costs use the same price table as the site chat (src/lib/support.ts).
 */
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlockParam, BetaMessageParam, BetaTool, BetaToolResultBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { isOpenAI, modelFor, openaiLoop } from "@/lib/openai";
import { costOf } from "@/lib/support";

export type LlmTool = { name: string; description: string; schema: Record<string, unknown>; run: (input: unknown) => Promise<unknown> };
export type Turn = { role: "user" | "assistant"; content: string };
export type LlmResult = { text: string; cost: number; calls: string[] };

/** The admin's model if its provider has a key; else OpenAI when its key is set (Artem's choice), else Claude. */
export function pickModel(chosen: string): string | null {
  const own = process.env.MANAGER_MODEL;
  // Without the admin's choice ChatGPT goes first, so a Claude name in MANAGER_MODEL counts only when there is no OpenAI key.
  return modelFor([chosen, own && (isOpenAI(own) || !process.env.OPENAI_API_KEY) ? own : ""]);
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

let anthropic: Anthropic | null = null;

/** Runs the model with tools until it answers in text (at most `maxTurns` rounds). null = no answer. */
export async function runLlm(o: { model: string; system: string; turns: Turn[]; tools: LlmTool[]; maxTurns?: number }): Promise<LlmResult | null> {
  const byName = new Map(o.tools.map((t) => [t.name, t]));
  const calls: string[] = [];
  let cost = 0;
  const max = o.maxTurns ?? 8;
  if (!o.turns.length) return null;

  if (isOpenAI(o.model)) {
    const r = await openaiLoop({
      model: o.model, system: o.system, turns: o.turns, maxTurns: max, maxTokens: 6000, timeout: 60_000, tools: o.tools,
      run: async (name, input) => JSON.stringify(await call(byName.get(name), input)).slice(0, 30_000),
      onUsage: (u) => { cost += costOf(o.model, u); },
    });
    return { text: r.text, cost, calls: r.calls };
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
