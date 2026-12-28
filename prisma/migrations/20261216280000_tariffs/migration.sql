-- CreateTable
CREATE TABLE "TariffLine" (
    "territory" TEXT NOT NULL,
    "hs6" TEXT NOT NULL,
    "ratePct" DECIMAL(8,3) NOT NULL,
    "specific" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "TariffLine_pkey" PRIMARY KEY ("territory","hs6")
);

-- CreateTable
CREATE TABLE "TariffImport" (
    "territory" TEXT NOT NULL,
    "year" INTEGER,
    "lines" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TariffImport_pkey" PRIMARY KEY ("territory")
);

