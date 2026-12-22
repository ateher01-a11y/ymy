import "server-only";
/**
 * ChatGPT for the whole site on one key, OPENAI_API_KEY: chat consultant, company managers, data check, purchase request reading,
 * message translation. Uses the Responses API: GPT-6 models call functions only there. Nothing is stored at OpenAI (store: false),
 * so the model's reasoning goes back with every next round in encrypted form.
 */
import OpenAI from "openai";
import type { Response, ResponseCreateParamsNonStreaming, ResponseInputItem } from "openai/resources/responses/responses";

export const isOpenAI = (model: string) => /^(gpt|o\d|chatgpt)/i.test(model);
export const openaiOn = () => !!process.env.OPENAI_API_KEY;
export const openaiModel = () => process.env.OPENAI_MODEL || "gpt-6-luna";
/** The first wanted model whose provider has a key; else ChatGPT when its key is set, else Claude; null = no key at all. */
export function modelFor(wanted: (string | undefined)[], claude = "claude-haiku-5-5"): string | null {
  const a = !!process.env.ANTHROPIC_API_KEY;
  const chosen = wanted.find((m) => m && (isOpenAI(m) ? openaiOn() : a));
  return chosen ?? (openaiOn() ? openaiModel() : a ? claude : null);
}

export type OpenAIUsage = { input_tokens: number; cache_read_input_tokens: number; output_tokens: number };
const usageOf = (r: Response): OpenAIUsage => {
  const cached = r.usage?.input_tokens_details?.cached_tokens ?? 0;
  return { input_tokens: (r.usage?.input_tokens ?? 0) - cached, cache_read_input_tokens: cached, output_tokens: r.usage?.output_tokens ?? 0 };
};
const reasons = (model: string) => /^(gpt-([5-9]|\d\d)|o\d)/i.test(model);
const common = (model: string, effort: "low" | "medium"): Pick<ResponseCreateParamsNonStreaming, "model" | "store" | "reasoning" | "include"> =>
  ({ model, store: false, ...(reasons(model) ? { reasoning: { effort }, include: ["reasoning.encrypted_content"] } : {}) });

let shared: OpenAI | null = null;
const siteClient = () => (shared ??= new OpenAI({ timeout: 60_000, maxRetries: 1 }));

export type OpenAITool = { name: string; description: string; schema: Record<string, unknown> };
/** Talks and calls functions until the model answers in text; text "" = rounds or tokens ran out. */
export async function openaiLoop(o: {
  model: string; system: string; turns: { role: "user" | "assistant"; content: string }[]; tools: OpenAITool[];
  run: (name: string, input: unknown, id: string) => Promise<string>; maxTurns: number; maxTokens: number; timeout: number; onUsage: (u: OpenAIUsage) => void;
}): Promise<{ text: string; calls: string[] }> {
  const input: ResponseInputItem[] = [...o.turns];
  const calls: string[] = [];
  // The schemas have optional fields, so strict mode, which is on by default here, is switched off.
  const tools = o.tools.map((t) => ({ type: "function" as const, name: t.name, description: t.description, parameters: t.schema, strict: false }));
  for (let i = 0; i < o.maxTurns; i++) {
    const res = await siteClient().responses.create({ ...common(o.model, "low"), instructions: o.system, input, tools, max_output_tokens: o.maxTokens }, { timeout: o.timeout });
    o.onUsage(usageOf(res));
    if (res.error) throw new Error(res.error.message);
    const uses = res.output.filter((x) => x.type === "function_call");
    if (!uses.length || res.status === "incomplete") return { text: res.output_text.trim(), calls };
    input.push(...(res.output as ResponseInputItem[]));
    for (const u of uses) {
      let args: unknown = {};
      try { args = JSON.parse(u.arguments || "{}"); } catch { /* the tool says what is missing */ }
      calls.push(u.name);
      input.push({ type: "function_call_output", call_id: u.call_id, output: await o.run(u.name, args, u.call_id) });
    }
  }
  return { text: "", calls };
}

/** One question, one answer: plain text, or JSON by a schema. */
export async function openaiAsk(o: {
  model: string; system: string; user: string; schema?: { name: string; schema: Record<string, unknown> }; effort?: "low" | "medium"; maxTokens: number; timeout: number; client?: OpenAI;
}): Promise<{ text: string; cut: boolean; usage: OpenAIUsage | null }> {
  const res = await (o.client ?? siteClient()).responses.create({
    ...common(o.model, o.effort ?? "low"), instructions: o.system, input: o.user, max_output_tokens: o.maxTokens,
    ...(o.schema ? { text: { format: { type: "json_schema" as const, strict: true, ...o.schema } } } : {}),
  }, { timeout: o.timeout });
  if (res.error) throw new Error(res.error.message);
  return { text: res.output_text.trim(), cut: res.status === "incomplete", usage: res.usage ? usageOf(res) : null };
}
