-- CreateTable
CREATE TABLE "CommodityPrice" (
    "code" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "usd" DECIMAL(16,4) NOT NULL,

    CONSTRAINT "CommodityPrice_pkey" PRIMARY KEY ("code","month")
);

-- CreateTable
CREATE TABLE "CommodityImport" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "lastMonth" TEXT,
    "series" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommodityImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommodityPrice_month_idx" ON "CommodityPrice"("month");

