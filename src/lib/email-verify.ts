import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { siteBase } from "@/lib/agent/offers";
import { getDictionary, type Locale } from "@/lib/i18n";
import { mailConfigured, sendMail } from "@/lib/mail";

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const LINK_HOURS = 48;
const PER_HOUR = 3;

/** Mails a one-time link that proves the person owns the address. False when mail is off, failed or was just sent. */
export async function sendEmailLink(user: { id: string; email: string; name: string | null }, lang: Locale): Promise<boolean> {
  if (!mailConfigured()) return false;
  const recent = await db.emailToken.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= PER_HOUR) return false;
  const token = randomBytes(32).toString("base64url");
  await db.emailToken.create({ data: { tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + LINK_HOURS * 3_600_000) } });
  const t = (await getDictionary(lang)).security;
  return sendMail({
    to: user.email,
    subject: t.mailSubject,
    text: [t.mailBody, "", `${siteBase()}/${lang}/verify?token=${token}`, "", t.mailIgnore, "", "YMY · ymy.ru"].join("\n"),
  });
}

/** Marks the address as confirmed; false for a used, expired or unknown link. */
export async function confirmEmail(token: string): Promise<boolean> {
  const row = token ? await db.emailToken.findUnique({ where: { tokenHash: sha256(token) } }) : null;
  if (!row || row.expiresAt < new Date()) return false;
  const used = await db.emailToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count !== 1) return false;
  await db.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } });
  return true;
}
