-- CreateTable
CREATE TABLE "TariffMeasure" (
    "territory" TEXT NOT NULL,
    "hs" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "leaves" JSONB NOT NULL DEFAULT '[]',
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TariffMeasure_pkey" PRIMARY KEY ("territory","hs")
);

-- CreateTable
CREATE TABLE "PartnerRate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "partnerName" TEXT,
    "kind" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "cityId" TEXT,
    "hsPrefix" TEXT,
    "unit" TEXT NOT NULL,
    "price" DECIMAL(18,4) NOT NULL,
    "minPrice" DECIMAL(18,2),
    "currency" TEXT NOT NULL,
    "validUntil" TIMESTAMP(3),
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PartnerRate_status_country_idx" ON "PartnerRate"("status", "country");

-- CreateIndex
CREATE INDEX "PartnerRate_companyId_idx" ON "PartnerRate"("companyId");

-- AddForeignKey
ALTER TABLE "PartnerRate" ADD CONSTRAINT "PartnerRate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

