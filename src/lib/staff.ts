import type { PrismaClient } from "@prisma/client";

/**
 * Platform staff rights. They are given only from the server (deploy or `npm run make-admin`), never by the site:
 * an address in ADMIN_EMAILS counts once its owner opened a link mailed to it. Every change is kept in StaffEvent.
 */
export async function grantStaff(db: PrismaClient, emails: string[]): Promise<string[]> {
  const list = emails.map((e) => e.toLowerCase());
  if (!list.length) return [];
  const users = await db.user.findMany({ where: { email: { in: list }, isAdmin: false, emailVerifiedAt: { not: null } }, select: { id: true, email: true } });
  for (const u of users) await setStaff(db, u.email, true, "deploy");
  return users.map((u) => u.email);
}

/** Gives or takes the rights and records it. Taking them, or giving them, ends the user's sessions. */
export async function setStaff(db: PrismaClient, email: string, on: boolean, via: "deploy" | "cli") {
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true } });
  if (!user) return false;
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { isAdmin: on } }),
    db.session.deleteMany({ where: { userId: user.id } }),
    db.staffEvent.create({ data: { email: email.toLowerCase(), action: on ? "grant" : "revoke", via } }),
  ]);
  return true;
}
