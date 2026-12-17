import "server-only";
/**
 * Optional model reading of a purchase request. Off unless ANTHROPIC_API_KEY is set: then Claude turns the buyer's
 * words into product, quantity, unit, city and date (any language, typos, synonyms like "арматура" for "rebar").
 * The rule parser (lib/agent/parse) always runs too and fills whatever the model leaves out.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";

const Read = z.object({
  product: z.string().describe("Short product search words in the request's language, without quantity, city or dates"),
  quantity: z.number().nullable(),
  unit: z.enum(["t", "kg", "pcs", "m3", "m2", "m", "set"]).nullable(),
  city: z.string().nullable().describe("Delivery city in English, or null"),
  deadline: z.string().nullable().describe("Needed-by date YYYY-MM-DD, or null"),
});

let client: Anthropic | null = null;

export async function readWithModel(text: string) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic({ timeout: 15_000, maxRetries: 1 });
  const res = await client.messages.parse({
    model: process.env.ASSISTANT_MODEL ?? "claude-opus-5-5",
    max_tokens: 1024,
    output_config: { effort: "low", format: zodOutputFormat(Read) },
    system: `You read wholesale purchase requests for a B2B marketplace. Today is ${new Date().toISOString().slice(0, 10)}. "до марта" / "by March" means the first day of that month, the next one in the future.`,
    messages: [{ role: "user", content: text.slice(0, 1000) }],
  });
  if (res.stop_reason === "refusal") return null;
  return res.parsed_output ?? null;
}
