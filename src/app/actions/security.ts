"use server";

import { redirect } from "next/navigation";
import { changePassword, endOtherSessions, getCurrentUser } from "@/lib/auth";
import { confirmEmail, sendEmailLink } from "@/lib/email-verify";
import { hasLocale, type Locale } from "@/lib/i18n";

const langOf = (fd: FormData): Locale => {
  const l = String(fd.get("lang") ?? "en");
  return hasLocale(l) ? l : "en";
};
async function me(lang: Locale) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login?next=/${lang}/account/security`);
  return user;
}

export async function resendEmailLink(fd: FormData) {
  const lang = langOf(fd);
  const user = await me(lang);
  const ok = !user.emailVerifiedAt && (await sendEmailLink(user, lang));
  redirect(`/${lang}/account/security?${ok ? "ok=mail" : "err=mail"}`);
}

/** The link in the e-mail opens a page with a button: mail scanners that open links by themselves confirm nothing. */
export async function verifyEmail(fd: FormData) {
  const lang = langOf(fd);
  const ok = await confirmEmail(String(fd.get("token") ?? ""));
  redirect(`/${lang}/verify?${ok ? "done=1" : "failed=1"}`);
}

export async function signOutOthers(fd: FormData) {
  const lang = langOf(fd);
  const user = await me(lang);
  await endOtherSessions(user.id);
  redirect(`/${lang}/account/security?ok=sessions`);
}

/** A new password needs the current one, and signs out every other device. */
export async function updatePassword(fd: FormData) {
  const lang = langOf(fd);
  const user = await me(lang);
  const next = String(fd.get("password") ?? "");
  if (next.length < 8 || next.length > 200) redirect(`/${lang}/account/security?err=short`);
  const ok = await changePassword(user.id, String(fd.get("current") ?? ""), next);
  redirect(`/${lang}/account/security?${ok ? "ok=password" : "err=current"}`);
}
