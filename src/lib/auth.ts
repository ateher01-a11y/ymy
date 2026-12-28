import "server-only";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { forgive, tooMany } from "@/lib/throttle";

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

const COOKIE = "ymy_session";
const SESSION_DAYS = 30;
// Platform staff sign in again every week.
const STAFF_SESSION_DAYS = 7;

// ---- passwords: scrypt with a per-user random salt, stored as "scrypt$salt$hash" (base64) ----

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [scheme, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(expected, actual);
}

// ---- sessions ----

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const staff = await db.user.findUnique({ where: { id: userId }, select: { isAdmin: true } });
  const expiresAt = new Date(Date.now() + (staff?.isAdmin ? STAFF_SESSION_DAYS : SESSION_DAYS) * 86_400_000);
  await db.session.create({ data: { tokenHash: sha256(token), userId, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function deleteSession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
  store.delete(COOKIE);
}

/** Signs the user out everywhere except this browser. */
export async function endOtherSessions(userId: string) {
  const token = (await cookies()).get(COOKIE)?.value;
  await db.session.deleteMany({ where: { userId, ...(token ? { tokenHash: { not: sha256(token) } } : {}) } });
}

/** Checks the current password, saves the new one and ends the user's other sessions. */
export async function changePassword(userId: string, current: string, next: string): Promise<boolean> {
  const row = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  // A stolen browser session must not become a way to guess the password.
  if (await tooMany([{ key: ["password", userId], max: 8, minutes: 15 }])) return false;
  if (!(await verifyPassword(current, row?.passwordHash ?? null))) return false;
  await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } });
  await endOtherSessions(userId);
  await forgive(["password", userId]);
  return true;
}

/** The signed-in user with their companies, or null. Reads cookies: render callers inside <Suspense>. */
export async function getCurrentUser() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { memberships: { include: { company: true } } } } },
  });
  if (!session || session.expiresAt < new Date()) return null;
  // Users of a blocked company are signed out everywhere (platform staff excepted).
  const m = session.user.memberships;
  if (!session.user.isAdmin && m.length > 0 && m.every((x) => x.company.blocked)) return null;
  const { passwordHash: _omit, ...user } = session.user;
  void _omit;
  return user;
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
