"use server";

import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CrmActivityKind, CrmStage } from "@prisma/client";
import { db } from "@/lib/db";
import { LEGAL_EDITION } from "@/config/legal";
import { createSession, getCurrentUser, hashPassword } from "@/lib/auth";
import { countryCodes } from "@/lib/countries";
import { hasLocale } from "@/lib/i18n";

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");
const opt = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v === "" ? null : v;
};

async function member(lang: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships[0];
  if (!m) redirect(`/${lang}/register`);
  return { user, company: m.company, role: m.role };
}

/** A contact of the signed-in user's company, or back to the CRM. */
async function ownContact(fd: FormData, lang: string) {
  const { user, company } = await member(lang);
  const contact = await db.crmContact.findFirst({ where: { id: String(fd.get("contactId")), ownerCompanyId: company.id } });
  if (!contact) redirect(`/${lang}/crm`);
  return { user, company, contact };
}

/** Only colleagues from the same company can be managers or assignees. */
async function colleague(companyId: string, userId: string | null) {
  if (!userId) return null;
  const m = await db.membership.findFirst({ where: { companyId, userId } });
  return m ? userId : null;
}

export async function createContact(fd: FormData) {
  const lang = langOf(fd);
  const { user, company } = await member(lang);
  const parsed = z
    .object({ name: z.string().trim().min(2).max(200), country: z.string().refine((c) => countryCodes.includes(c)).nullable(), email: z.email().nullable() })
    .safeParse({ name: fd.get("name"), country: opt(fd, "country"), email: opt(fd, "email") });
  if (!parsed.success) redirect(`/${lang}/crm/new?error=1`);
  const c = await db.crmContact.create({
    data: {
      ownerCompanyId: company.id,
      name: parsed.data.name,
      country: parsed.data.country,
      email: parsed.data.email,
      contactPerson: opt(fd, "contactPerson"),
      phone: opt(fd, "phone"),
      tags: String(fd.get("tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 20),
      stage: "LEAD",
      managerId: user.id,
    },
  });
  redirect(`/${lang}/crm/contacts/${c.id}`);
}

export async function updateContact(fd: FormData) {
  const lang = langOf(fd);
  const { user, company, contact } = await ownContact(fd, lang);
  const stage = z.enum(CrmStage).safeParse(fd.get("stage"));
  const email = opt(fd, "email");
  const data = {
    contactPerson: opt(fd, "contactPerson"),
    email: email && z.email().safeParse(email).success ? email : contact.email,
    phone: opt(fd, "phone"),
    tags: String(fd.get("tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 20),
    managerId: await colleague(company.id, opt(fd, "managerId")),
    ...(stage.success ? { stage: stage.data } : {}),
  };
  await db.crmContact.update({ where: { id: contact.id }, data });
  if (stage.success && stage.data !== contact.stage) {
    await db.crmActivity.create({ data: { contactId: contact.id, userId: user.id, kind: "SYSTEM", body: `stage|${stage.data}` } });
  }
  redirect(`/${lang}/crm/contacts/${contact.id}`);
}

/** Moves a card on the pipeline board. */
export async function moveStage(fd: FormData) {
  const lang = langOf(fd);
  const { user, contact } = await ownContact(fd, lang);
  const stage = z.enum(CrmStage).safeParse(fd.get("stage"));
  if (stage.success && stage.data !== contact.stage) {
    await db.$transaction([
      db.crmContact.update({ where: { id: contact.id }, data: { stage: stage.data } }),
      db.crmActivity.create({ data: { contactId: contact.id, userId: user.id, kind: "SYSTEM", body: `stage|${stage.data}` } }),
    ]);
  }
  redirect(`/${lang}/crm${fd.get("mine") ? "?mine=1" : ""}`);
}

export async function addActivity(fd: FormData) {
  const lang = langOf(fd);
  const { user, contact } = await ownContact(fd, lang);
  const kind = z.enum(CrmActivityKind).exclude(["SYSTEM"]).safeParse(fd.get("kind"));
  const body = String(fd.get("body") ?? "").trim().slice(0, 4000);
  if (kind.success && body) await db.crmActivity.create({ data: { contactId: contact.id, userId: user.id, kind: kind.data, body } });
  revalidatePath(`/${lang}/crm/contacts/${contact.id}`);
}

export async function addTask(fd: FormData) {
  const lang = langOf(fd);
  const { user, company } = await member(lang);
  const contactId = opt(fd, "contactId");
  const contact = contactId ? await db.crmContact.findFirst({ where: { id: contactId, ownerCompanyId: company.id } }) : null;
  const title = String(fd.get("title") ?? "").trim().slice(0, 300);
  const due = z.coerce.date().safeParse(opt(fd, "dueAt"));
  if (title) {
    await db.crmTask.create({
      data: {
        ownerCompanyId: company.id,
        contactId: contact?.id,
        assigneeId: (await colleague(company.id, opt(fd, "assigneeId"))) ?? user.id,
        title,
        dueAt: due.success ? due.data : null,
      },
    });
  }
  redirect(String(fd.get("back") ?? "") .startsWith(`/${lang}/crm`) ? String(fd.get("back")) : `/${lang}/crm/tasks`);
}

export async function toggleTask(fd: FormData) {
  const lang = langOf(fd);
  const { company } = await member(lang);
  const task = await db.crmTask.findFirst({ where: { id: String(fd.get("taskId")), ownerCompanyId: company.id } });
  if (task) await db.crmTask.update({ where: { id: task.id }, data: { done: !task.done } });
  redirect(String(fd.get("back") ?? "").startsWith(`/${lang}/crm`) ? String(fd.get("back")) : `/${lang}/crm/tasks`);
}

// ---- Team ---------------------------------------------------------------

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export type InviteState = { link?: string; error?: "invalid" | "notAllowed" | "exists" };

/** Owner/admin invites a colleague; the link is shown once to pass on (no email sending yet). */
export async function inviteMember(_prev: InviteState, fd: FormData): Promise<InviteState> {
  const lang = langOf(fd);
  const { company, role } = await member(lang);
  if (!["owner", "admin"].includes(role)) return { error: "notAllowed" };
  const email = z.email().safeParse(String(fd.get("email") ?? "").trim().toLowerCase());
  const newRole = fd.get("role") === "admin" ? "admin" : "member";
  if (!email.success) return { error: "invalid" };
  const already = await db.membership.findFirst({ where: { companyId: company.id, user: { email: email.data } } });
  if (already) return { error: "exists" };
  const token = randomBytes(24).toString("base64url");
  await db.invitation.create({
    data: { companyId: company.id, email: email.data, role: newRole, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 7 * 86_400_000) },
  });
  revalidatePath(`/${lang}/account/team`);
  return { link: `/${lang}/invite/${token}` };
}

export type AcceptState = { error?: "invalid" | "expired" | "emailTaken" };

export async function acceptInvite(_prev: AcceptState, fd: FormData): Promise<AcceptState> {
  const lang = langOf(fd);
  const inv = await db.invitation.findUnique({ where: { tokenHash: sha256(String(fd.get("token") ?? "")) } });
  if (!inv || inv.acceptedAt) return { error: "invalid" };
  if (inv.expiresAt < new Date()) return { error: "expired" };
  const parsed = z.object({ name: z.string().trim().min(2).max(120), password: z.string().min(8).max(200) }).safeParse({ name: fd.get("name"), password: fd.get("password") });
  if (!parsed.success) return { error: "invalid" };
  if (await db.user.findUnique({ where: { email: inv.email } })) return { error: "emailTaken" };
  const user = await db.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { email: inv.email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password), locale: lang, termsVersion: LEGAL_EDITION, termsAcceptedAt: new Date() } });
    await tx.membership.create({ data: { userId: u.id, companyId: inv.companyId, role: inv.role } });
    await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
    return u;
  });
  await createSession(user.id);
  redirect(`/${lang}/crm`);
}
