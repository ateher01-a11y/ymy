import "server-only";
import { db } from "@/lib/db";

/** Operator settings with defaults: commission rate and bank / insurance tariff overrides. */
export const DEFAULTS = {
  commissionRate: "2", // % of the accepted goods; changeable in Admin → Settings
  bankServices: "", // JSON overrides of BANK_SERVICES
  tradeCosts: "", // JSON overrides of COST_DEFAULTS (customs, certificates, port, money…)
  planPrices: "", // JSON { "seller.pro": "…", … }: prices shown on /pricing; empty = "on request"
  contacts: "", // JSON { phone, email, telegram, whatsapp, hours }: shown in the chat widget and on /info/contacts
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
