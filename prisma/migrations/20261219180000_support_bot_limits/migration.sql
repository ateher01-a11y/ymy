-- AI consultant budget: cost of each AI reply
ALTER TABLE "SupportMessage" ADD COLUMN IF NOT EXISTS "costUsd" DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS "SupportMessage_createdAt_idx" ON "SupportMessage"("createdAt");

-- Answer base of the site chat
CREATE TABLE IF NOT EXISTS "SupportAnswer" (
    "id" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'ai',
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "hits" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupportAnswer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SupportAnswer_lang_approved_idx" ON "SupportAnswer"("lang", "approved");
