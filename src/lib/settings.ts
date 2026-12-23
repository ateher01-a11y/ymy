import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";

/** Operator settings with defaults: commission rate and bank / insurance tariff overrides. */
export const DEFAULTS = {
  commissionRate: "2", // % of the accepted goods; changeable in Admin → Settings
  bankServices: "", // JSON overrides of BANK_SERVICES
  tradeCosts: "", // JSON overrides of COST_DEFAULTS (customs, certificates, port, money…)
  planPrices: "", // JSON { "seller.pro": "…", … }: prices shown on /pricing; empty = "on request"
  contacts: "", // JSON { phone, email, telegram, whatsapp, hours }: shown in the chat widget and on /info/contacts
  botLimits: "", // JSON BotLimits (src/lib/support.ts): AI consultant's budget, message limits, rules; Admin → Chats
  botAlert: "",
  botError: "", // why the chat's AI gave no answer last time (JSON BotError); empty = it answers
  managerLimits: "", // JSON ManagerLimits (src/lib/manager): AI account managers' budget, limits, mode, rules; Admin → AI managers
  managerAlert: "", // last budget alert of the account managers sent to Telegram
  aiLimits: "", // JSON AiLimits (src/lib/ai/llm.ts): budget, model and rules of the data assistant; Admin → AI data check
  aiAlert: "", // last budget alert of the data assistant sent to Telegram
  aiSelftest: "", // JSON result of the last run of the assistant's examples
  feedRedirects: "", // JSON { "old address": "new address" }: approved repairs of tariff readers
  producersIndex: "", // "index": unclaimed producer pages (/producers/...) open to search engines; empty = noindex
  demoMode: "", // "hide" | "show": invented demo companies for visitors (src/lib/db.ts); empty = DEMO_MODE env or "hide" // last budget alert sent to Telegram ("day:2026-12-19" / "month:2026-12"), so it goes once
} as const;
export type SettingKey = keyof typeof DEFAULTS;

export async function getSetting(key: SettingKey): Promise<string> {
  const row = await db.platformSetting.findUnique({ where: { key } }).catch(() => null);
  return row?.value ?? DEFAULTS[key];
}

export async function setSetting(key: SettingKey, value: string) {
  await db.platformSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

/** Commission for a seller: a per-company rate would go here; for now one platform rate. */
export async function commissionRate(): Promise<number> {
  const v = Number((await getSetting("commissionRate")).replace(",", "."));
  return Number.isFinite(v) && v >= 0 && v <= 50 ? v : 2;
}

/** Cache tag of the settings public pages show (fee rate, plan prices, contacts); their admin actions drop it. */
export const SETTINGS_TAG = "settings";

/** A setting for prerendered public pages: cached hourly and refreshed when the admin saves it. */
export async function publicSetting(key: "commissionRate" | "planPrices" | "contacts"): Promise<string> {
  "use cache";
  cacheLife("hours");
  cacheTag(SETTINGS_TAG);
  return getSetting(key);
}

/** The commission rate for public pages (cached, see publicSetting). */
export async function publicCommissionRate(): Promise<number> {
  const v = Number((await publicSetting("commissionRate")).replace(",", "."));
  return Number.isFinite(v) && v >= 0 && v <= 50 ? v : 2;
}
