-- Site chat widget with the AI consultant, callback requests, manager hand-off
ALTER TYPE "InquiryKind" ADD VALUE IF NOT EXISTS 'CALLBACK';
ALTER TYPE "InquiryKind" ADD VALUE IF NOT EXISTS 'CHAT';
ALTER TABLE "Inquiry" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "Inquiry" ADD COLUMN IF NOT EXISTS "chatId" TEXT;

CREATE TABLE IF NOT EXISTS "SupportChat" (
    "id" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "page" TEXT,
    "ipHash" TEXT,
    "userId" TEXT,
    "name" TEXT,
    "contact" TEXT,
    "humanAt" TIMESTAMP(3),
    "done" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupportChat_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SupportChat_done_updatedAt_idx" ON "SupportChat"("done", "updatedAt");
CREATE INDEX IF NOT EXISTS "SupportChat_ipHash_createdAt_idx" ON "SupportChat"("ipHash", "createdAt");

CREATE TABLE IF NOT EXISTS "SupportMessage" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SupportMessage_chatId_createdAt_idx" ON "SupportMessage"("chatId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "SupportChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
