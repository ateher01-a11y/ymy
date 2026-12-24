-- Demo companies get a flag, so the operator can hide all invented data from visitors in one switch.
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "demo" BOOLEAN NOT NULL DEFAULT false;

-- Seed data: companies named "(demo)", the generated demo catalog (regScheme DEMO) and test carriers (DEMO-FREIGHT).
UPDATE "Company" SET "demo" = true WHERE "name" ILIKE '%(demo)%' OR "regScheme" LIKE 'DEMO%' OR "name" ILIKE 'ТЕСТ Claude%';

-- "Forgot password" links.
CREATE TABLE IF NOT EXISTS "PasswordReset" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PasswordReset_tokenHash_key" ON "PasswordReset"("tokenHash");
CREATE INDEX IF NOT EXISTS "PasswordReset_userId_idx" ON "PasswordReset"("userId");
DO $$ BEGIN
  ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
