"use server";

import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { siteBase } from "@/lib/agent/offers";
import { createSession, hashPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Locale } from "@/lib/i18n";
import { mailConfigured, sendMail } from "@/lib/mail";

export type ResetState = { sent?: boolean; noMail?: boolean; error?: "invalid" | "expired" | "mismatch"; email?: string };

const LINK_MINUTES = 60;
const PER_HOUR = 3;
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const langOf = (fd: FormData): Locale => {
  const l = String(fd.get("lang") ?? "en");
  return hasLocale(l) ? l : "en";
};

/**
 * "Forgot password": mails a one-time link valid for an hour. The answer is the same whether
 * or not the address is registered, so the form can't be used to find out who has an account.
 */
export async function requestPasswordReset(_prev: ResetState, fd: FormData): Promise<ResetState> {
  const lang = langOf(fd);
  const email = z.email().trim().toLowerCase().safeParse(fd.get("email"));
  if (!email.success) return { error: "invalid", email: String(fd.get("email") ?? "") };
  if (!mailConfigured()) return { noMail: true, email: email.data };

  const user = await db.user.findUnique({ where: { email: email.data }, select: { id: true, name: true, locale: true } });
  if (user) {
    const recent = await db.passwordReset.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
    if (recent < PER_HOUR) {
      const token = randomBytes(32).toString("base64url");
      await db.passwordReset.create({ data: { tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000) } });
      const t = (await getDictionary(lang)).auth.reset;
      const link = `${siteBase()}/${lang}/reset?token=${token}`;
      await sendMail({
        to: email.data,
        subject: t.mailSubject,
        text: [t.mailHello.replace("{name}", user.name ?? ""), "", t.mailBody, "", link, "", t.mailIgnore, "", "YMY · ymy.ru"].join("\n"),
      });
    }
  }
  return { sent: true, email: email.data };
}

/** Sets the new password from a valid link, signs out every other session and signs the user in. */
export async function resetPassword(_prev: ResetState, fd: FormData): Promise<ResetState> {
  const lang = langOf(fd);
  const token = String(fd.get("token") ?? "");
  const password = String(fd.get("password") ?? "");
  if (password.length < 8 || password.length > 200) return { error: "invalid" };
  if (password !== String(fd.get("password2") ?? "")) return { error: "mismatch" };
  const row = token ? await db.passwordReset.findUnique({ where: { tokenHash: sha256(token) } }) : null;
  if (!row || row.usedAt || row.expiresAt < new Date()) return { error: "expired" };

  const hash = await hashPassword(password);
  await db.$transaction([
    db.user.update({ where: { id: row.userId }, data: { passwordHash: hash, emailVerifiedAt: new Date() } }),
    db.passwordReset.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() } }),
    db.session.deleteMany({ where: { userId: row.userId } }),
  ]);
  await createSession(row.userId);
  redirect(`/${lang}/account`);
}
