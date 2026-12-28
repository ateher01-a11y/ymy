"use server";

import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CompanyType, ProducerStage } from "@prisma/client";
import { siteBase } from "@/lib/agent/offers";
import { LEGAL_EDITION } from "@/config/legal";
import { createSession, hashPassword } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin";
import { dbAll as db } from "@/lib/db";
import { getDictionary, hasLocale, type Locale } from "@/lib/i18n";
import { mailConfigured, sendMail } from "@/lib/mail";
import { itemsToDrafts } from "@/lib/producer-items";
import { FREE_MAIL, emailOnDomain } from "@/lib/producers";
import { setSetting } from "@/lib/settings";
import { entitySlug } from "@/lib/slug";
import { telegram } from "@/lib/support";

export type ClaimState = { sent?: boolean; review?: boolean; done?: boolean; error?: "invalid" | "taken" | "expired" | "password" | "limit"; email?: string; fields?: Record<string, string> };

const LINK_HOURS = 48;
const PER_HOUR = 5;
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const langOf = (fd: FormData): Locale => {
  const l = String(fd.get("lang") ?? "en");
  return hasLocale(l) ? l : "en";
};
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);

const claimSchema = z.object({
  slug: z.string().min(1).max(200),
  email: z.email().trim().toLowerCase(),
  name: z.string().trim().min(2).max(120),
  position: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  message: z.string().trim().max(2000).optional(),
});

/** Company type of a claimed page: carriers for logistics, traders for wholesale, otherwise a manufacturer. */
function companyType(industries: string[]): CompanyType {
  if (industries[0] === "logistics") return "CARRIER";
  if (industries[0] === "trade") return "SUPPLIER";
  return "MANUFACTURER";
}

/** Moves the operator's funnel forward, never back (a later stage stays). */
const ORDER: ProducerStage[] = ["FOUND", "EMAILED", "REPLIED", "CLAIMED", "PRODUCTS", "DEAL"];
async function advance(id: string, stage: ProducerStage) {
  const p = await db.producer.findUnique({ where: { id }, select: { stage: true } });
  if (!p || p.stage === "REMOVED" || ORDER.indexOf(p.stage) >= ORDER.indexOf(stage)) return;
  await db.producer.update({ where: { id }, data: { stage, stageAt: new Date() } });
}

/**
 * "This is my company": an address on the company's own domain gets a confirmation link (48 h);
 * any other address (a free mailbox, a group domain) goes to the operator, who checks it by hand.
 */
export async function requestClaim(_prev: ClaimState, fd: FormData): Promise<ClaimState> {
  const lang = langOf(fd);
  const raw = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
  const parsed = claimSchema.safeParse(raw);
  if (!parsed.success) return { error: "invalid", fields: raw };
  const d = parsed.data;
  const p = await db.producer.findUnique({ where: { slug: d.slug } });
  if (!p || p.hidden) return { error: "invalid", fields: raw };
  if (p.companyId) return { error: "taken", fields: raw };
  const recent = await db.producerClaim.count({ where: { producerId: p.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= PER_HOUR) return { error: "limit", fields: raw };

  const domainMatch = emailOnDomain(d.email, p.domain) && !FREE_MAIL.test(d.email);
  const viaMail = domainMatch && mailConfigured();
  const token = randomBytes(32).toString("base64url");
  await db.producerClaim.create({
    data: {
      producerId: p.id, kind: "claim", email: d.email, name: d.name, position: d.position || null, phone: d.phone || null, message: d.message || null, lang,
      domainMatch, status: viaMail ? "pending" : "review", tokenHash: viaMail ? sha256(token) : null, expiresAt: viaMail ? new Date(Date.now() + LINK_HOURS * 3_600_000) : null,
    },
  });
  await advance(p.id, "REPLIED");
  await telegram(`🏭 Заявка «Это моя компания»: ${p.name} (${p.country})\n${d.name}${d.position ? `, ${d.position}` : ""} · ${d.email}${d.phone ? ` · ${d.phone}` : ""}\n${domainMatch ? "Почта на домене компании" : `Почта НЕ на домене ${p.domain ?? "—"}: проверить вручную`} → Админка → Производители\n${siteBase()}/ru/producers/${p.slug}`);
  if (!viaMail) return { review: true, email: d.email };

  const t = (await getDictionary(lang)).producers;
  const ok = await sendMail({
    to: d.email,
    subject: t.mailSubject.replace("{name}", p.name),
    text: [t.mailHello.replace("{name}", d.name), "", t.mailBody.replace("{name}", p.name), "", `${siteBase()}/${lang}/producers/confirm?token=${token}`, "", t.mailIgnore, "", "YMY · ymy.ru"].join("\n"),
  });
  if (!ok) {
    await db.producerClaim.updateMany({ where: { tokenHash: sha256(token) }, data: { status: "review" } });
    return { review: true, email: d.email };
  }
  return { sent: true, email: d.email };
}

/** Creates the supplier account from the page: company with the page's data, the claimant as its owner. */
async function takeOver(producerId: string, email: string, name: string | null, lang: Locale, passwordHash: string | null) {
  return db.$transaction(async (tx) => {
    const p = await tx.producer.findUniqueOrThrow({ where: { id: producerId } });
    if (p.companyId) throw new Error("taken");
    const about = (p.about ?? {}) as Record<string, string>;
    const company = await tx.company.create({
      data: {
        slug: entitySlug(p.name), type: companyType(p.industries), name: p.name, country: p.country, city: p.city,
        website: p.website ? (p.website.startsWith("http") ? p.website : `https://${p.website}`) : null,
        description: Object.keys(about).length ? about : p.siteText ? { [lang]: p.siteText } : undefined,
      },
    });
    let user = await tx.user.findUnique({ where: { email } });
    // The link came by e-mail, so the address is proven. An account opened earlier without that proof may belong to
    // someone else who typed this address: the password set now replaces theirs and their sessions end.
    if (!user) user = await tx.user.create({ data: { email, name, passwordHash, locale: lang, emailVerifiedAt: new Date(), termsVersion: LEGAL_EDITION, termsAcceptedAt: new Date() } });
    else if (passwordHash) {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, emailVerifiedAt: new Date() } });
      await tx.session.deleteMany({ where: { userId: user.id } });
    }
    await tx.membership.create({ data: { userId: user.id, companyId: company.id, role: "owner" } });
    await tx.producer.update({ where: { id: p.id }, data: { companyId: company.id, stage: "CLAIMED", stageAt: new Date() } });
    await itemsToDrafts(tx, p.id, company.id, p.country);
    return { user, company, producer: p };
  }, { timeout: 30_000 });
}

/** The link from the e-mail: the address is proven, so the account is created (or joined) and signed in. */
export async function confirmClaim(_prev: ClaimState, fd: FormData): Promise<ClaimState> {
  const lang = langOf(fd);
  const token = str(fd, "token", 100);
  const claim = token ? await db.producerClaim.findUnique({ where: { tokenHash: sha256(token) }, include: { producer: true } }) : null;
  if (!claim || claim.kind !== "claim" || claim.status !== "pending" || (claim.expiresAt && claim.expiresAt < new Date())) return { error: "expired" };
  if (claim.producer.companyId) return { error: "taken" };
  const existing = await db.user.findUnique({ where: { email: claim.email }, select: { passwordHash: true, emailVerifiedAt: true } });
  const proven = !!existing?.passwordHash && !!existing.emailVerifiedAt;
  const password = String(fd.get("password") ?? "");
  if (!proven && (password.length < 8 || password.length > 200)) return { error: "password" };
  const hash = !proven ? await hashPassword(password) : null;
  const { user, company } = await takeOver(claim.producerId, claim.email, claim.name, lang, hash);
  await db.producerClaim.update({ where: { id: claim.id }, data: { status: "done", doneAt: new Date(), tokenHash: null } });
  await createSession(user.id);
  await telegram(`✅ Компания подтвердила страницу: ${company.name} (${company.country}) · ${claim.email}`);
  redirect(`/${lang}/account?claimed=${company.id}`);
}

const removeSchema = z.object({ slug: z.string().min(1).max(200), email: z.email().trim().toLowerCase(), message: z.string().trim().max(2000).optional() });

/**
 * "Remove this page": from the invitation letter's link (its key) the page goes at once; from an address on the
 * company's domain after the e-mailed link; from anyone else the operator decides.
 */
export async function requestRemoval(_prev: ClaimState, fd: FormData): Promise<ClaimState> {
  const lang = langOf(fd);
  const key = str(fd, "k", 64);
  const slug = str(fd, "slug");
  const p = await db.producer.findUnique({ where: { slug } });
  if (!p) return { error: "invalid" };
  if (key && key === p.letterKey) {
    await db.producer.update({ where: { id: p.id }, data: { hidden: true, stage: "REMOVED", stageAt: new Date() } });
    await db.producerClaim.create({ data: { producerId: p.id, kind: "remove", email: p.emails[0] ?? "letter", message: str(fd, "message", 2000) || null, lang, status: "done", doneAt: new Date(), domainMatch: true } });
    await telegram(`🗑 Страница удалена по ссылке из письма: ${p.name} (${p.country})`);
    revalidatePath(`/${lang}/producers`);
    return { done: true };
  }
  const raw = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
  const parsed = removeSchema.safeParse(raw);
  if (!parsed.success) return { error: "invalid", fields: raw };
  const d = parsed.data;
  const recent = await db.producerClaim.count({ where: { producerId: p.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= PER_HOUR) return { error: "limit", fields: raw };
  const domainMatch = emailOnDomain(d.email, p.domain) && !FREE_MAIL.test(d.email);
  const viaMail = domainMatch && mailConfigured();
  const token = randomBytes(32).toString("base64url");
  await db.producerClaim.create({
    data: { producerId: p.id, kind: "remove", email: d.email, message: d.message || null, lang, domainMatch, status: viaMail ? "pending" : "review", tokenHash: viaMail ? sha256(token) : null, expiresAt: viaMail ? new Date(Date.now() + LINK_HOURS * 3_600_000) : null },
  });
  await telegram(`🗑 Просьба удалить страницу: ${p.name} (${p.country}) · ${d.email}${domainMatch ? "" : " (почта не на домене компании)"}${d.message ? `\n${d.message}` : ""}`);
  if (!viaMail) return { review: true, email: d.email };
  const t = (await getDictionary(lang)).producers;
  const ok = await sendMail({
    to: d.email,
    subject: t.removeMailSubject.replace("{name}", p.name),
    text: [t.removeMailBody.replace("{name}", p.name), "", `${siteBase()}/${lang}/producers/confirm?token=${token}`, "", t.mailIgnore, "", "YMY · ymy.ru"].join("\n"),
  });
  return ok ? { sent: true, email: d.email } : { review: true, email: d.email };
}

/** The removal link from the e-mail (a button press, so mail scanners that open links remove nothing). */
export async function confirmRemoval(_prev: ClaimState, fd: FormData): Promise<ClaimState> {
  const token = str(fd, "token", 100);
  const claim = token ? await db.producerClaim.findUnique({ where: { tokenHash: sha256(token) } }) : null;
  if (!claim || claim.kind !== "remove" || claim.status !== "pending" || (claim.expiresAt && claim.expiresAt < new Date())) return { error: "expired" };
  await db.$transaction([
    db.producer.update({ where: { id: claim.producerId }, data: { hidden: true, stage: "REMOVED", stageAt: new Date() } }),
    db.producerClaim.update({ where: { id: claim.id }, data: { status: "done", doneAt: new Date(), tokenHash: null } }),
  ]);
  return { done: true };
}

// ---- operator (Admin → Producers) ----

const STAGES = ["FOUND", "EMAILED", "REPLIED", "CLAIMED", "PRODUCTS", "DEAL", "REMOVED"] as const;

/** One producer: stage, note, hidden. */
export async function updateProducer(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const id = str(fd, "id", 40);
  const stage = str(fd, "stage", 20) as ProducerStage;
  const data: { stage?: ProducerStage; stageAt?: Date; emailedAt?: Date; note?: string | null; hidden?: boolean } = {};
  const cur = await db.producer.findUnique({ where: { id }, select: { stage: true } });
  if (!cur) return;
  if ((STAGES as readonly string[]).includes(stage) && stage !== cur.stage) {
    data.stage = stage;
    data.stageAt = new Date();
    if (stage === "EMAILED") data.emailedAt = new Date();
    if (stage === "REMOVED") data.hidden = true;
  }
  if (fd.has("note")) data.note = str(fd, "note", 2000) || null;
  if (fd.has("hidden")) data.hidden = fd.get("hidden") === "1";
  await db.producer.update({ where: { id }, data });
  revalidatePath(`/${lang}/admin`);
}

/**
 * Bulk stage change: a pasted list of e-mails, sites or page addresses (one per line), e.g. "these 40 were e-mailed today".
 * Only moves forward, except REMOVED.
 */
export async function bulkProducers(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const stage = str(fd, "stage", 20) as ProducerStage;
  if (!(STAGES as readonly string[]).includes(stage)) redirect(`/${lang}/admin?tab=producers`);
  const items = String(fd.get("list") ?? "").split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 5000);
  const emails = items.filter((s) => s.includes("@"));
  const slugs = items.map((s) => s.match(/\/producers\/([a-z0-9-]+)/)?.[1]).filter((s): s is string => Boolean(s));
  const domains = items.filter((s) => !s.includes("@") && !s.includes("/producers/")).map((s) => s.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]);
  const where = { OR: [{ emails: { hasSome: emails } }, { slug: { in: slugs } }, { domain: { in: domains } }] };
  const before = stage === "REMOVED" ? STAGES.filter((s) => s !== "REMOVED") : ORDER.slice(0, ORDER.indexOf(stage));
  const r = await db.producer.updateMany({
    where: { AND: [where, { stage: { in: [...before] } }] },
    data: { stage, stageAt: new Date(), ...(stage === "EMAILED" ? { emailedAt: new Date() } : {}), ...(stage === "REMOVED" ? { hidden: true } : {}) },
  });
  redirect(`/${lang}/admin?tab=producers&bulk=${r.count}`);
}

/** Operator's decision on a claim or removal request that could not be proven by e-mail. */
export async function decideProducerClaim(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const claim = await db.producerClaim.findUnique({ where: { id: str(fd, "id", 40) }, include: { producer: true } });
  if (!claim || !["review", "pending"].includes(claim.status)) redirect(`/${lang}/admin?tab=producers`);
  if (fd.get("decision") !== "approve") {
    await db.producerClaim.update({ where: { id: claim.id }, data: { status: "rejected", doneAt: new Date(), tokenHash: null } });
    redirect(`/${lang}/admin?tab=producers`);
  }
  if (claim.kind === "remove") {
    await db.producer.update({ where: { id: claim.producerId }, data: { hidden: true, stage: "REMOVED", stageAt: new Date() } });
    await db.producerClaim.update({ where: { id: claim.id }, data: { status: "done", doneAt: new Date(), tokenHash: null } });
    redirect(`/${lang}/admin?tab=producers`);
  }
  if (claim.producer.companyId) redirect(`/${lang}/admin?tab=producers`);
  const { user } = await takeOver(claim.producerId, claim.email, claim.name, hasLocale(claim.lang) ? claim.lang : "en", null);
  await db.producerClaim.update({ where: { id: claim.id }, data: { status: "done", doneAt: new Date(), tokenHash: null } });
  // The new owner sets a password from a one-time link (7 days): mailed when mail works, otherwise shown to the operator to send.
  const token = randomBytes(32).toString("base64url");
  await db.passwordReset.create({ data: { tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
  const cl = hasLocale(claim.lang) ? claim.lang : "en";
  const link = `${siteBase()}/${cl}/reset?token=${token}`;
  const t = (await getDictionary(cl)).producers;
  const mailed = await sendMail({ to: claim.email, subject: t.approvedSubject.replace("{name}", claim.producer.name), text: [t.approvedBody.replace("{name}", claim.producer.name), "", link, "", "YMY · ymy.ru"].join("\n") });
  redirect(`/${lang}/admin?tab=producers${mailed ? "&mailed=1" : `&link=${encodeURIComponent(link)}`}`);
}


/** Search engines on unclaimed pages: "index" or noindex (default). */
export async function setProducersIndex(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  await setSetting("producersIndex", fd.get("mode") === "index" ? "index" : "");
  revalidatePath("/", "layout");
  redirect(`/${lang}/admin?tab=producers`);
}
