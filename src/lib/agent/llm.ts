import "server-only";
/**
 * Optional model reading of a purchase request. Off without a key: ChatGPT (OPENAI_API_KEY) or Claude (ANTHROPIC_API_KEY) turns the buyer's
 * words into product, quantity, unit, city and date (any language, typos, synonyms like "арматура" for "rebar").
 * The rule parser (lib/agent/parse) always runs too and fills whatever the model leaves out.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { isOpenAI, modelFor, openaiAsk } from "@/lib/openai";

const Read = z.object({
  product: z.string().describe("Short product search words in the request's language, without quantity, city or dates"),
  quantity: z.number().nullable(),
  unit: z.enum(["t", "kg", "pcs", "m3", "m2", "m", "set"]).nullable(),
  city: z.string().nullable().describe("Delivery city in English, or null"),
  deadline: z.string().nullable().describe("Needed-by date YYYY-MM-DD, or null"),
});

let client: Anthropic | null = null;

export async function readWithModel(text: string) {
  const model = modelFor([process.env.ASSISTANT_MODEL], "claude-opus-5-5");
  if (!model) return null;
  const system = `You read wholesale purchase requests for a B2B marketplace. Today is ${new Date().toISOString().slice(0, 10)}. "до марта" / "by March" means the first day of that month, the next one in the future.`;
  if (isOpenAI(model)) {
    const { $schema: _s, ...schema } = z.toJSONSchema(Read) as Record<string, unknown>;
    void _s;
    const r = await openaiAsk({ model, system, user: text.slice(0, 1000), schema: { name: "request", schema }, maxTokens: 2000, timeout: 15_000 });
    return Read.parse(JSON.parse(r.text));
  }
  client ??= new Anthropic({ timeout: 15_000, maxRetries: 1 });
  const res = await client.messages.parse({
    model,
    max_tokens: 1024,
    output_config: { effort: "low", format: zodOutputFormat(Read) },
    system,
    messages: [{ role: "user", content: text.slice(0, 1000) }],
  });
  if (res.stop_reason === "refusal") return null;
  return res.parsed_output ?? null;
}
