-- AI account manager: one per company or producer page, with its message history on every channel.
DO $$ BEGIN
  CREATE TYPE "ManagerStage" AS ENUM ('NEW', 'CONTACTED', 'REPLIED', 'CLAIMED', 'PROFILE', 'PRODUCTS', 'ACTIVE', 'DEAL', 'LOST');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ManagedAccount" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "producerId" TEXT,
    "name" TEXT NOT NULL,
    "lang" TEXT NOT NULL DEFAULT 'en',
    "country" TEXT,
    "email" TEXT,
    "emails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "telegramChatId" TEXT,
    "key" TEXT NOT NULL,
    "stage" "ManagerStage" NOT NULL DEFAULT 'NEW',
    "stageAt" TIMESTAMP(3),
    "memory" TEXT NOT NULL DEFAULT '',
    "score" INTEGER,
    "optOut" BOOLEAN NOT NULL DEFAULT false,
    "optOutAt" TIMESTAMP(3),
    "humanUntil" TIMESTAMP(3),
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "escalated" BOOLEAN NOT NULL DEFAULT false,
    "escalation" TEXT,
    "escalatedAt" TIMESTAMP(3),
    "nextAt" TIMESTAMP(3),
    "nextNote" TEXT,
    "followups" INTEGER NOT NULL DEFAULT 0,
    "lastInAt" TIMESTAMP(3),
    "lastOutAt" TIMESTAMP(3),
    "unread" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ManagedAccount_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ManagedAccount_companyId_key" ON "ManagedAccount"("companyId");
CREATE UNIQUE INDEX IF NOT EXISTS "ManagedAccount_producerId_key" ON "ManagedAccount"("producerId");
CREATE UNIQUE INDEX IF NOT EXISTS "ManagedAccount_telegramChatId_key" ON "ManagedAccount"("telegramChatId");
CREATE UNIQUE INDEX IF NOT EXISTS "ManagedAccount_key_key" ON "ManagedAccount"("key");
CREATE INDEX IF NOT EXISTS "ManagedAccount_nextAt_idx" ON "ManagedAccount"("nextAt");
CREATE INDEX IF NOT EXISTS "ManagedAccount_escalated_updatedAt_idx" ON "ManagedAccount"("escalated", "updatedAt");
CREATE INDEX IF NOT EXISTS "ManagedAccount_stage_idx" ON "ManagedAccount"("stage");

CREATE TABLE IF NOT EXISTS "ManagerMessage" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "subject" TEXT,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "externalId" TEXT,
    "costUsd" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ManagerMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ManagerMessage_accountId_createdAt_idx" ON "ManagerMessage"("accountId", "createdAt");
CREATE INDEX IF NOT EXISTS "ManagerMessage_createdAt_idx" ON "ManagerMessage"("createdAt");
CREATE INDEX IF NOT EXISTS "ManagerMessage_externalId_idx" ON "ManagerMessage"("externalId");

DO $$ BEGIN
  ALTER TABLE "ManagedAccount" ADD CONSTRAINT "ManagedAccount_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ManagedAccount" ADD CONSTRAINT "ManagedAccount_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "Producer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ManagerMessage" ADD CONSTRAINT "ManagerMessage_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ManagedAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
