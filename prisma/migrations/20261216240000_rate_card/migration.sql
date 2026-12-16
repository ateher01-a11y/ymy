-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "unitVolumeM3" DECIMAL(14,4);

-- CreateTable
CREATE TABLE "FreightRateCard" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "scenario" TEXT NOT NULL DEFAULT 'normal',
    "rates" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FreightRateCard_pkey" PRIMARY KEY ("id")
);

