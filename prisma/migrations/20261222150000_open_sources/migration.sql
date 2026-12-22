-- CreateTable
CREATE TABLE "TariffFeed" (
    "territory" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "version" TEXT,
    "lines" INTEGER NOT NULL DEFAULT 0,
    "unread" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "loadedAt" TIMESTAMP(3),

    CONSTRAINT "TariffFeed_pkey" PRIMARY KEY ("territory")
);

-- CreateTable
CREATE TABLE "OpenSource" (
    "url" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "topics" TEXT[],
    "name" TEXT NOT NULL,
    "access" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "http" INTEGER,
    "hash" TEXT,
    "checkedAt" TIMESTAMP(3),
    "changedAt" TIMESTAMP(3),
    "note" TEXT,

    CONSTRAINT "OpenSource_pkey" PRIMARY KEY ("url")
);

-- CreateIndex
CREATE INDEX "OpenSource_country_idx" ON "OpenSource"("country");

-- CreateIndex
CREATE INDEX "OpenSource_checkedAt_idx" ON "OpenSource"("checkedAt");

