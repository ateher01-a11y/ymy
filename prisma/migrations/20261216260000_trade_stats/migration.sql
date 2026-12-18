-- CreateTable
CREATE TABLE "TradeStatGroup" (
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "worldUsdM" DECIMAL(18,3) NOT NULL,
    "countries" INTEGER NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TradeStatGroup_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "TradeStat" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "usdM" DECIMAL(18,3) NOT NULL,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "TradeStat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TradeStat_key_rank_idx" ON "TradeStat"("key", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "TradeStat_key_country_key" ON "TradeStat"("key", "country");

