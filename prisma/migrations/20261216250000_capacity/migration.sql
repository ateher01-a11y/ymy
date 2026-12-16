-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "capacityMaxMonth" DECIMAL(18,3),
ADD COLUMN     "capacityMonth" DECIMAL(18,3),
ADD COLUMN     "capacityRampDays" INTEGER,
ADD COLUMN     "hsCode" TEXT;

-- CreateIndex
CREATE INDEX "Product_hsCode_idx" ON "Product"("hsCode");

