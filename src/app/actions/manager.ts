"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { dbAll as db } from "@/lib/db";
import { hasLocale, type Locale } from "@/lib/i18n";
import { BOT_MODELS } from "@/lib/support";
import { setSetting } from "@/lib/settings";
import { requireCompany } from "@/lib/seller";
import { accountForCompany, addNote, checkStop, incoming, operatorSend, runManagers, sendDraft, type Channel, type ManagerLimits } from "@/lib/manager";

const langOf = (fd: FormData): Locale => {
  const l = String(fd.get("lang") ?? "en");
  return hasLocale(l) ? l : "en";
};
const s = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);

// ---------- the company ----------

/** Account → AI manager: a member writes to the company's manager (trusted: signed in). */
export async function managerSend(fd: FormData) {
  const lang = langOf(fd);
  const { company } = await requireCompany(lang);
  const text = String(fd.get("text") ?? "").trim().slice(0, 8000);
  const a = await accountForCompany(company.id);
  if (a && text) await incoming(a.id, { channel: "site", text, trusted: true });
  if (a) await db.managedAccount.update({ where: { id: a.id }, data: { lang } }).catch(() => null);
  revalidatePath(`/${lang}/account/manager`);
  redirect(`/${lang}/account/manager`);
}

/** Account → AI manager: letters from the bot on / off. */
export async function managerLetters(fd: FormData) {
  const lang = langOf(fd);
  const { company } = await requireCompany(lang);
  const a = await accountForCompany(company.id);
  if (a) await db.managedAccount.update({ where: { id: a.id }, data: fd.get("on") === "1" ? { optOut: false, optOutAt: null } : { optOut: true, optOutAt: new Date(), nextAt: null } });
  redirect(`/${lang}/account/manager`);
}

/** The unsubscribe link from a letter (a button press, so link scanners don't unsubscribe anyone). */
export async function managerStop(fd: FormData) {
  const lang = langOf(fd);
  const id = s(fd, "a", 40);
  const a = await db.managedAccount.findUnique({ where: { id } });
  if (a && checkStop(id, s(fd, "k", 40), a.key)) {
    await db.managedAccount.update({ where: { id }, data: { optOut: true, optOutAt: new Date(), nextAt: null } });
    await db.managerMessage.create({ data: { accountId: id, channel: "email", direction: "internal", author: "system", text: "Отписались по ссылке из письма" } });
  }
  redirect(`/${lang}/manager/stop?a=${id}&k=${s(fd, "k", 40)}&done=1`);
}

// ---------- admin ----------

const back = (lang: string, id?: string, extra = "") => `/${lang}/admin?tab=managers${id ? `&acc=${id}` : ""}${extra}`;

/** Admin → AI managers: everything the operator does with one company. */
export async function managerAdmin(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const id = s(fd, "id", 40);
  const op = s(fd, "op", 20);
  const a = id ? await db.managedAccount.findUnique({ where: { id } }) : null;
  if (!a) redirect(back(lang));
  const now = new Date();
  switch (op) {
    case "send": {
      const ch = s(fd, "channel", 10) as Channel | "";
      await operatorSend(a.id, String(fd.get("text") ?? ""), ch === "email" || ch === "site" || ch === "telegram" ? ch : undefined);
      break;
    }
    case "note":
      await addNote(a.id, String(fd.get("text") ?? ""));
      break;
    case "takeover":
      await db.managedAccount.update({ where: { id }, data: { humanUntil: new Date(now.getTime() + Number(s(fd, "hours", 4) || 24) * 3_600_000) } });
      break;
    case "release":
      await db.managedAccount.update({ where: { id }, data: { humanUntil: null, paused: false } });
      break;
    case "pause":
      await db.managedAccount.update({ where: { id }, data: { paused: true } });
      break;
    case "resolve":
      await db.managedAccount.update({ where: { id }, data: { escalated: false, unread: false } });
      break;
    case "read":
      await db.managedAccount.update({ where: { id }, data: { unread: false } });
      break;
    case "optout":
      await db.managedAccount.update({ where: { id }, data: a.optOut ? { optOut: false, optOutAt: null } : { optOut: true, optOutAt: now, nextAt: null } });
      break;
    case "save": {
      const stage = s(fd, "stage", 20);
      const email = s(fd, "email", 200).toLowerCase();
      const next = s(fd, "nextAt", 20);
      await db.managedAccount.update({
        where: { id },
        data: {
          memory: String(fd.get("memory") ?? "").slice(0, 6000),
          ...(["NEW", "CONTACTED", "REPLIED", "CLAIMED", "PROFILE", "PRODUCTS", "ACTIVE", "DEAL", "LOST"].includes(stage) && stage !== a.stage ? { stage: stage as never, stageAt: now } : {}),
          ...(email && email.includes("@") ? { email, emails: [...new Set([...a.emails, email])] } : {}),
          nextAt: next ? new Date(next) : null,
          nextNote: s(fd, "nextNote", 300) || null,
          lang: hasLocale(s(fd, "alang", 5)) ? s(fd, "alang", 5) : a.lang,
        },
      });
      break;
    }
    case "draft":
      await sendDraft(s(fd, "msg", 40), String(fd.get("text") ?? "") || undefined);
      break;
    case "dropdraft":
      await db.managerMessage.deleteMany({ where: { id: s(fd, "msg", 40), accountId: id, status: "draft" } });
      break;
  }
  revalidatePath(`/${lang}/admin`);
  redirect(back(lang, id));
}

const num = (fd: FormData, k: string, max: number) => {
  const v = Number(String(fd.get(k) ?? "").replace(",", "."));
  return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0;
};

/** Admin → AI managers: budget, limits, mode, model, rules. */
export async function saveManagerLimits(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const model = s(fd, "model", 40);
  const followupDays = s(fd, "followupDays", 60).split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 1 && n <= 60).slice(0, 6);
  const v: ManagerLimits = {
    enabled: fd.get("enabled") === "on",
    mode: fd.get("mode") === "draft" ? "draft" : "auto",
    model: (BOT_MODELS as readonly string[]).includes(model) ? model : "",
    dailyUsd: num(fd, "dailyUsd", 10_000),
    monthlyUsd: num(fd, "monthlyUsd", 100_000),
    perAccountDay: Math.round(num(fd, "perAccountDay", 1000)),
    sendsPerDay: Math.round(num(fd, "sendsPerDay", 10_000)),
    followupDays: followupDays.length ? followupDays : [3, 7, 14],
    coldFollowups: fd.get("coldFollowups") === "on",
    takeoverHours: Math.round(num(fd, "takeoverHours", 24 * 30)) || 24,
    rules: String(fd.get("rules") ?? "").trim().slice(0, 3000),
  };
  await setSetting("managerLimits", JSON.stringify(v));
  redirect(back(lang, undefined, "&saved=1#manager-limits"));
}

/** Admin: run the managers now (new managers + due follow-ups), as the cron does. */
export async function runManagersNow(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const r = await runManagers({ max: Math.round(num(fd, "max", 200)) || 20 });
  redirect(back(lang, undefined, `&run=${encodeURIComponent(JSON.stringify(r))}`));
}
