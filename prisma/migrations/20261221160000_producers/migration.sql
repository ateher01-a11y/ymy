-- Producer directory: unclaimed company pages from public data, claims / removal requests, operator's funnel.
DO $$ BEGIN
  CREATE TYPE "ProducerStage" AS ENUM ('FOUND', 'EMAILED', 'REPLIED', 'CLAIMED', 'PRODUCTS', 'DEAL', 'REMOVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "Producer" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nativeName" TEXT,
    "country" TEXT NOT NULL,
    "city" TEXT,
    "website" TEXT,
    "domain" TEXT,
    "industries" TEXT[],
    "products" JSONB,
    "about" JSONB,
    "siteText" TEXT,
    "founded" INTEGER,
    "heavy" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL,
    "emails" TEXT[],
    "letterKey" TEXT NOT NULL,
    "stage" "ProducerStage" NOT NULL DEFAULT 'FOUND',
    "stageAt" TIMESTAMP(3),
    "emailedAt" TIMESTAMP(3),
    "note" TEXT,
    "views" INTEGER NOT NULL DEFAULT 0,
    "letterVisits" INTEGER NOT NULL DEFAULT 0,
    "lastVisitAt" TIMESTAMP(3),
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "companyId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Producer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Producer_slug_key" ON "Producer"("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "Producer_companyId_key" ON "Producer"("companyId");
CREATE INDEX IF NOT EXISTS "Producer_country_hidden_idx" ON "Producer"("country", "hidden");
CREATE INDEX IF NOT EXISTS "Producer_stage_idx" ON "Producer"("stage");
DO $$ BEGIN
  ALTER TABLE "Producer" ADD CONSTRAINT "Producer_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ProducerClaim" (
    "id" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "position" TEXT,
    "phone" TEXT,
    "message" TEXT,
    "lang" TEXT NOT NULL DEFAULT 'en',
    "domainMatch" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "tokenHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProducerClaim_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ProducerClaim_tokenHash_key" ON "ProducerClaim"("tokenHash");
CREATE INDEX IF NOT EXISTS "ProducerClaim_status_idx" ON "ProducerClaim"("status");
CREATE INDEX IF NOT EXISTS "ProducerClaim_producerId_idx" ON "ProducerClaim"("producerId");
DO $$ BEGIN
  ALTER TABLE "ProducerClaim" ADD CONSTRAINT "ProducerClaim_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "Producer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Search in the directory by name.
CREATE INDEX IF NOT EXISTS "Producer_name_lower_idx" ON "Producer"(lower("name"));
