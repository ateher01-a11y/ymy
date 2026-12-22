// Platform staff rights, from the server only:
//   npm run make-admin -- someone@example.com            give
//   npm run make-admin -- --revoke someone@example.com   take away
//   npm run make-admin -- --list                         who has them and the history
import { PrismaClient } from "@prisma/client";
import { setStaff } from "../src/lib/staff";

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith("--"));
const db = new PrismaClient();

async function main() {
  if (args.includes("--list")) {
    const staff = await db.user.findMany({ where: { isAdmin: true }, select: { email: true, emailVerifiedAt: true, createdAt: true } });
    for (const u of staff) console.log(`${u.email}  registered ${u.createdAt.toISOString().slice(0, 10)}  e-mail ${u.emailVerifiedAt ? "confirmed" : "NOT confirmed"}`);
    for (const e of await db.staffEvent.findMany({ orderBy: { createdAt: "asc" } })) console.log(`  ${e.createdAt.toISOString()}  ${e.action}  ${e.email}  (${e.via})`);
    return;
  }
  if (!email) throw new Error("Usage: npm run make-admin -- [--revoke] <email> | --list");
  const on = !args.includes("--revoke");
  if (!(await setStaff(db, email, on, "cli"))) throw new Error(`No user with email ${email}`);
  console.log(`${email}: platform admin rights ${on ? "given" : "taken away"}, sign in again`);
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
