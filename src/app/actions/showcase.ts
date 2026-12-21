"use server";
import { urlKey } from "@/lib/slug";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

const url = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    return ["http:", "https:"].includes(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
};

/** Supplier's own showcase links. Changing the audit report drops level 3 until the platform checks the new one. */
export async function saveShowcase(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const user = await getCurrentUser();
  const m = user?.memberships[0];
  if (!m || !["owner", "admin"].includes(m.role)) redirect(`/${lang}/account`);
  const audit = url(fd.get("auditReportUrl"));
  const c = m.company;
  await db.company.update({
    where: { id: c.id },
    data: {
      videoUrl: url(fd.get("videoUrl")),
      tourUrl: url(fd.get("tourUrl")),
      auditReportUrl: audit,
      auditBy: String(fd.get("auditBy") ?? "").trim().slice(0, 120) || null,
      ...(audit !== c.auditReportUrl ? { auditAt: null, verifyLevel: Math.min(c.verifyLevel, 2) } : {}),
    },
  });
  revalidatePath(`/${lang}/companies/${urlKey(c)}`);
  revalidatePath(`/${lang}/account/verification`);
}

/** Platform staff set the verification level after a visit or after checking the audit report. */
export async function setVerifyLevel(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const user = await getCurrentUser();
  if (!user?.isAdmin) redirect(`/${lang}`);
  const id = String(fd.get("companyId") ?? "");
  const level = Math.max(0, Math.min(3, Math.floor(Number(fd.get("level")) || 0)));
  await db.company.update({ where: { id }, data: { verifyLevel: level, verified: level >= 1 ? true : undefined, auditAt: level >= 3 ? new Date() : undefined } });
  revalidatePath(`/${lang}/companies/${id}`);
}
