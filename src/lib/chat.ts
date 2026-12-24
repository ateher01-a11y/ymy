import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { isOpenAI, modelFor, openaiAsk } from "@/lib/openai";

export const CONTEXT_TYPES = ["PRODUCT", "RFQ", "OFFER", "COMPANY", "DEAL", "FREIGHT"] as const;
export type ContextType = (typeof CONTEXT_TYPES)[number];

/** Where the conversation's subject lives in the portal. */
export function contextLink(type: string | null, id: string | null, slug?: string | null) {
  if (!type || !id) return null;
  switch (type) {
    case "PRODUCT": return `/products/${slug ?? id}`;
    case "RFQ": return `/rfq/${id}`;
    case "OFFER": return `/logistics/${id}`;
    case "COMPANY": return `/companies/${id}`;
    case "DEAL": return `/deals/${id}`;
    case "FREIGHT": return `/freight/tenders/${id}`;
    default: return null;
  }
}

/** The same two companies talking about the same thing keep one thread. */
export async function findOrCreateConversation(o: { from: string; to: string; subject: string; contextType?: string | null; contextId?: string | null }) {
  const existing = await db.conversation.findFirst({
    where: {
      contextType: o.contextType ?? null,
      contextId: o.contextId ?? null,
      AND: [{ members: { some: { companyId: o.from } } }, { members: { some: { companyId: o.to } } }],
    },
  });
  if (existing) return existing;
  return db.conversation.create({
    data: {
      subject: o.subject.slice(0, 200),
      contextType: o.contextType ?? null,
      contextId: o.contextId ?? null,
      members: { create: [{ companyId: o.from, lastReadAt: new Date() }, { companyId: o.to }] },
    },
  });
}

/** Messages from other companies that this company has not opened yet. */
export async function unreadCount(companyId: string) {
  const rows = await db.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n FROM "ChatMessage" m
    JOIN "ConversationMember" cm ON cm."conversationId" = m."conversationId" AND cm."companyId" = ${companyId}
    WHERE m."companyId" <> ${companyId} AND (cm."lastReadAt" IS NULL OR m."createdAt" > cm."lastReadAt")`;
  return Number(rows[0]?.n ?? 0);
}

/** Rough script-based language guess, enough to decide whether to offer a translation. */
export function guessLang(text: string): string | null {
  const s = text.replace(/[\s\d\p{P}\p{S}]/gu, "");
  if (!s) return null;
  const count = (re: RegExp) => (s.match(re) ?? []).length / s.length;
  if (count(/[\u0400-\u04FF]/g) > 0.5) return "ru";
  if (count(/[\u4E00-\u9FFF]/g) > 0.3) return "zh";
  if (count(/[\u0600-\u06FF]/g) > 0.5) return "ar";
  if (/[ğşıİ]/.test(text)) return "tr";
  if (/[äöüß]/i.test(text)) return "de";
  if (/[ñ¿¡]/.test(text)) return "es";
  if (/[ãõç]/.test(text)) return "pt";
  if (/[àèìòù]/.test(text) && !/[éêë]/.test(text)) return "it";
  if (/[éèêàçœ]/.test(text)) return "fr";
  if (count(/[a-z]/gi) > 0.8) return "en";
  return null;
}

const translateModel = () => modelFor([process.env.TRANSLATE_MODEL]);
export const translatorOn = () => !!translateModel();

let client: Anthropic | null = null;

/** Machine translation of a chat message; null when no model key is configured or the call fails. */
export async function translate(text: string, target: string): Promise<string | null> {
  const model = translateModel();
  if (!model) return null;
  const system = `Translate the user's business message into the language with ISO code "${target}". Keep numbers, units, prices, product codes and names exactly. Reply with the translation only.`;
  try {
    if (isOpenAI(model)) {
      const r = await openaiAsk({ model, system, user: text.slice(0, 4000), maxTokens: 4000, timeout: 20_000 });
      return r.cut ? null : r.text || null;
    }
    client ??= new Anthropic({ timeout: 15_000, maxRetries: 1 });
    const res = await client.messages.create({
      model,
      max_tokens: 2000,
      system,
      messages: [{ role: "user", content: text.slice(0, 4000) }],
    });
    const out = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    return out || null;
  } catch {
    return null;
  }
}
