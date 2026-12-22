"use server";
import { ensureCompanyManager } from "@/lib/manager";
import { entitySlug } from "@/lib/slug";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { adoptGuest } from "@/lib/cart";
import { z } from "zod";
import { CompanyType } from "@prisma/client";
import { db } from "@/lib/db";
import { createSession, deleteSession, getCurrentUser, hashPassword, verifyPassword } from "@/lib/auth";
import { countryCodes } from "@/lib/countries";
import { hasLocale } from "@/lib/i18n";
import { LEGAL_EDITION } from "@/config/legal";
import { sendEmailLink } from "@/lib/email-verify";
import { clientIp, forgive, tooMany } from "@/lib/throttle";

/** Error codes are translated on the client from the dictionary. */
export type FormState = {
  error?: "invalid" | "emailTaken" | "badCredentials" | "unauthorized" | "blocked" | "tooMany";
  fields?: Record<string, string>;
  saved?: boolean;
};

const localeOf = (formData: FormData) => {
  const lang = String(formData.get("lang") ?? "en");
  return hasLocale(lang) ? lang : "en";
};

const registerSchema = z.object({
  companyName: z.string().trim().min(2).max(200),
  companyType: z.enum(CompanyType),
  country: z.string().refine((c) => countryCodes.includes(c)),
  city: z.string().trim().max(120).optional(),
  regNumber: z.string().trim().max(64).optional(),
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8).max(200),
});

export async function register(_prev: FormState, formData: FormData): Promise<FormState> {
  const lang = localeOf(formData);
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const parsed = registerSchema.safeParse(raw);
  const { password: _pw, ...fields } = raw;
  void _pw;
  if (!parsed.success) return { error: "invalid", fields };

  const d = parsed.data;
  const ip = clientIp(await headers()) ?? "unknown";
  if (await tooMany([{ key: ["register", ip], max: 10, minutes: 60 }])) return { error: "tooMany", fields };
  if (await db.user.findUnique({ where: { email: d.email } })) return { error: "emailTaken", fields };

  const user = await db.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: { slug: entitySlug(d.companyName), type: d.companyType, name: d.companyName, country: d.country, city: d.city || null, regNumber: d.regNumber || null },
    });
    return tx.user.create({
      data: {
        email: d.email,
        name: d.name,
        passwordHash: await hashPassword(d.password),
        // Staff rights are never given here: anyone can type any address (see scripts/make-admin.ts).
        termsVersion: LEGAL_EDITION,
        termsAcceptedAt: new Date(),
        locale: lang,
        memberships: { create: { companyId: company.id, role: "owner" } },
      },
    });
  });

  await createSession(user.id);
  await adoptGuest(user.id);
  await sendEmailLink(user, lang).catch(() => false);
  // The company's AI manager: its welcome message goes out with the next managers' run.
  const m = await db.membership.findFirst({ where: { userId: user.id }, select: { companyId: true } });
  if (m) await ensureCompanyManager(m.companyId);
  redirect(safeNext(formData) ?? `/${lang}/account`);
}

const loginSchema = z.object({ email: z.email().trim().toLowerCase(), password: z.string().min(1) });

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const lang = localeOf(formData);
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  const fields = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { error: "invalid", fields };

  const ip = clientIp(await headers()) ?? "unknown";
  const account = ["login", parsed.data.email, ip];
  const blocked = await tooMany([
    { key: account, max: 8, minutes: 15 },
    { key: ["login-ip", ip], max: 60, minutes: 15 },
    // The same account tried from many addresses.
    { key: ["login-account", parsed.data.email], max: 60, minutes: 60 },
  ]);
  if (blocked) return { error: "tooMany", fields };

  const user = await db.user.findUnique({ where: { email: parsed.data.email }, include: { memberships: { include: { company: true } } } });
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    return { error: "badCredentials", fields };
  }
  if (!user.isAdmin && user.memberships.length > 0 && user.memberships.every((m) => m.company.blocked)) {
    return { error: "blocked", fields };
  }
  await forgive(account);
  await createSession(user.id);
  await adoptGuest(user.id);
  redirect(safeNext(formData) ?? `/${lang}/account`);
}

/** Where to go after sign-in: only a path on this site. */
function safeNext(fd: FormData) {
  const n = String(fd.get("next") ?? "");
  return /^\/[a-z]{2}\/[\w\-/?=&%+.,~*]*$/.test(n) && !n.startsWith("//") ? n : null;
}

export async function logout(formData: FormData) {
  await deleteSession();
  redirect(`/${localeOf(formData)}`);
}

const profileSchema = z.object({
  companyId: z.string(),
  name: z.string().trim().min(2).max(200),
  city: z.string().trim().max(120).optional(),
  regNumber: z.string().trim().max(64).optional(),
  website: z.union([z.url(), z.literal("")]).optional(),
  description: z.string().trim().max(4000).optional(),
});

export async function updateCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const lang = localeOf(formData);
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);

  const raw = Object.fromEntries(formData) as Record<string, string>;
  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) return { error: "invalid", fields: raw };
  const d = parsed.data;

  const membership = user.memberships.find((m) => m.companyId === d.companyId && ["owner", "admin"].includes(m.role));
  if (!membership) return { error: "unauthorized", fields: raw };

  // Description is stored per language; editing in one language keeps the others.
  const existing = (membership.company.description as Record<string, string> | null) ?? {};
  await db.company.update({
    where: { id: d.companyId },
    data: {
      name: d.name,
      city: d.city || null,
      regNumber: d.regNumber || null,
      website: d.website || null,
      description: { ...existing, [lang]: d.description ?? "" },
    },
  });
  return { saved: true, fields: raw };
}
