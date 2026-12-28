"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";
import { newApiKey } from "@/lib/api/auth";
import { decide } from "@/lib/agent/actions";

export type AgentKeyState = { error?: "invalid" | "notAllowed"; key?: string };

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");
const usd = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n < 1e12 ? new Prisma.Decimal(Math.round(n * 100) / 100) : undefined;
};

/** Agent keys, limits and approvals are managed by the company owner or an admin. */
async function manager(lang: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login?next=/${lang}/account/agents`);
  const m = user.memberships[0];
  if (!m) redirect(`/${lang}/register`);
  return { user, company: m.company, allowed: ["owner", "admin"].includes(m.role) };
}

export async function createAgentKey(_prev: AgentKeyState, fd: FormData): Promise<AgentKeyState> {
  const lang = langOf(fd);
  const { user, company, allowed } = await manager(lang);
  if (!allowed) return { error: "notAllowed" };
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const maxOrderUsd = usd(fd.get("maxOrderUsd"));
  const dailyUsd = usd(fd.get("dailyUsd"));
  if (name.length < 2 || maxOrderUsd === undefined || dailyUsd === undefined) return { error: "invalid" };
  const scopes = fd.get("level") === "order" ? ["read", "order"] : ["read"];
  const k = newApiKey();
  await db.apiKey.create({ data: { companyId: company.id, name, prefix: k.prefix, keyHash: k.keyHash, scopes, agent: true, maxOrderUsd, dailyUsd, createdById: user.id } });
  revalidatePath(`/${lang}/account/agents`);
  return { key: k.key };
}

export async function updateAgentKey(fd: FormData) {
  const lang = langOf(fd);
  const { company, allowed } = await manager(lang);
  const maxOrderUsd = usd(fd.get("maxOrderUsd"));
  const dailyUsd = usd(fd.get("dailyUsd"));
  if (allowed && maxOrderUsd !== undefined && dailyUsd !== undefined) {
    const scopes = fd.get("level") === "order" ? ["read", "order"] : ["read"];
    await db.apiKey.updateMany({ where: { id: String(fd.get("keyId")), companyId: company.id, agent: true, revokedAt: null }, data: { maxOrderUsd, dailyUsd, scopes } });
  }
  redirect(`/${lang}/account/agents`);
}

export async function revokeAgentKey(fd: FormData) {
  const lang = langOf(fd);
  const { company, allowed } = await manager(lang);
  if (allowed) {
    const id = String(fd.get("keyId"));
    await db.apiKey.updateMany({ where: { id, companyId: company.id, revokedAt: null }, data: { revokedAt: new Date() } });
    // What this key left waiting is no longer wanted.
    await db.agentAction.updateMany({ where: { keyId: id, companyId: company.id, status: "PENDING" }, data: { status: "REJECTED", decidedAt: new Date() } });
  }
  redirect(`/${lang}/account/agents`);
}

/** A person confirms or rejects what an agent left waiting; confirmation runs it. */
export async function decideAgentAction(fd: FormData) {
  const lang = langOf(fd);
  const { user, company, allowed } = await manager(lang);
  if (allowed) await decide(String(fd.get("actionId")), company.id, user.id, fd.get("approve") === "1");
  redirect(`/${lang}/account/agents`);
}
