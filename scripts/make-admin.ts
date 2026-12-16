// Gives a registered user platform-staff rights: npm run make-admin -- someone@example.com
import { PrismaClient } from "@prisma/client";

const email = process.argv[2];
if (!email) {
  console.error("Usage: npm run make-admin -- <email>");
  process.exit(1);
}
const db = new PrismaClient();
db.user
  .update({ where: { email }, data: { isAdmin: true } })
  .then((u) => console.log(`${u.email} is now a platform admin`))
  .catch(() => {
    console.error(`No user with email ${email}`);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
