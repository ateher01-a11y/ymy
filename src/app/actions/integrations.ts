"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { newApiKey } from "@/lib/api/auth";
import { safeOutboundUrl } from "@/lib/egress";
import { WEBHOOK_EVENTS, sendPing } from "@/lib/webhooks";
import { applyStock, fetchFeed, parseFeed, resolveCountry } from "@/lib/stock";

const FEED_UNITS = ["pcs", "t", "kg", "m", "m2", "m3", "l", "set", "pallet", "TEU"];

export type KeyState = { error?: "invalid" | "notAllowed"; key?: string };
export type HookState = { error?: "invalid" | "url" | "notAllowed"; saved?: boolean };
export type ImportState = { error?: "invalid" | "feed" | "empty"; message?: string; result?: { total: number; updated: number; created: number; errors: number } };

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");

/** Keys and webhooks are managed by the company owner or an admin. */
async function manager(lang: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships[0];
  if (!m) redirect(`/${lang}/register`);
  return { user, company: m.company, allowed: ["owner", "admin"].includes(m.role) };
}

export async function createApiKey(_prev: KeyState, fd: FormData): Promise<KeyState> {
  const lang = langOf(fd);
  const { user, company, allowed } = await manager(lang);
  if (!allowed) return { error: "notAllowed" };
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const scopes = ["read", ...(fd.get("write") === "on" ? ["write"] : [])];
  if (name.length < 2) return { error: "invalid" };
  const k = newApiKey();
  await db.apiKey.create({ data: { companyId: company.id, name, prefix: k.prefix, keyHash: k.keyHash, scopes, createdById: user.id } });
  revalidatePath(`/${lang}/account/integrations`);
  return { key: k.key };
}

export async function revokeApiKey(fd: FormData) {
  const lang = langOf(fd);
  const { company, allowed } = await manager(lang);
  if (allowed) await db.apiKey.updateMany({ where: { id: String(fd.get("keyId")), companyId: company.id, revokedAt: null }, data: { revokedAt: new Date() } });
  redirect(`/${lang}/account/integrations`);
}

export async function addWebhook(_prev: HookState, fd: FormData): Promise<HookState> {
  const lang = langOf(fd);
  const { company, allowed } = await manager(lang);
  if (!allowed) return { error: "notAllowed" };
  const url = z.url().safeParse(String(fd.get("url") ?? "").trim());
  const events = fd.getAll("events").map(String).filter((e) => (WEBHOOK_EVENTS as readonly string[]).includes(e));
  if (!url.success || events.length === 0) return { error: "invalid" };
  if (!(await safeOutboundUrl(url.data))) return { error: "url" };
  await db.webhookEndpoint.create({ data: { companyId: company.id, url: url.data, events, secret: `whsec_${randomBytes(24).toString("base64url")}` } });
  revalidatePath(`/${lang}/account/integrations`);
  return { saved: true };
}

export async function removeWebhook(fd: FormData) {
  const lang = langOf(fd);
  const { company, allowed } = await manager(lang);
  if (allowed) await db.webhookEndpoint.deleteMany({ where: { id: String(fd.get("endpointId")), companyId: company.id } });
  redirect(`/${lang}/account/integrations`);
}

/** Sends a sample event to check that the receiver answers and verifies the signature. */
export async function testWebhook(fd: FormData) {
  const lang = langOf(fd);
  const { company, allowed } = await manager(lang);
  const ep = await db.webhookEndpoint.findFirst({ where: { id: String(fd.get("endpointId")), companyId: company.id } });
  if (allowed && ep) await sendPing(ep);
  redirect(`/${lang}/account/integrations`);
}

/** Price/stock feed: a link the portal downloads, or a CSV/YML file uploaded from the computer. */
export async function importFeed(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const lang = langOf(fd);
  const { company } = await manager(lang);
  const url = String(fd.get("url") ?? "").trim();
  const file = fd.get("file");
  let text = "";
  let source = "file";
  try {
    if (file instanceof File && file.size > 0) {
      if (file.size > 10_000_000) return { error: "feed", message: "> 10 MB" };
      text = await file.text();
      source = file.name.slice(0, 60) || "file";
    } else if (url) {
      if (!z.url().safeParse(url).success) return { error: "invalid" };
      text = await fetchFeed(url);
      source = `url:${new URL(url).host}`;
    } else {
      return { error: "invalid" };
    }
  } catch (e) {
    return { error: "feed", message: (e as Error).message };
  }
  const rows = parseFeed(text);
  if (!rows.length) return { error: "empty" };
  // Category and country for new rows that carry none (a YML feed usually has neither).
  const defCat = String(fd.get("defaultCategoryId") ?? "");
  const categoryId = defCat && (await db.category.findUnique({ where: { id: defCat }, select: { id: true } }))?.id;
  const origin = resolveCountry(String(fd.get("defaultOrigin") ?? "") || undefined);
  const unit = String(fd.get("defaultUnit") ?? "");
  const run = await applyStock(company.id, rows, source, { categoryId: categoryId || undefined, origin, unit: FEED_UNITS.includes(unit) ? unit : undefined, locale: lang });
  revalidatePath(`/${lang}/account/integrations`);
  revalidatePath(`/${lang}/account/products`);
  return { result: { total: run.total, updated: run.updated, created: run.created, errors: Array.isArray(run.errors) ? run.errors.length : 0 } };
}
