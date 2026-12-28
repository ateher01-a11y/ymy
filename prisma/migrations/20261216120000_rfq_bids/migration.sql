-- CreateEnum
CREATE TYPE "BidStatus" AS ENUM ('ACTIVE', 'WITHDRAWN', 'WON', 'LOST');

-- AlterTable
ALTER TABLE "Bid" ADD COLUMN     "status" "BidStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "bidId" TEXT;

-- AlterTable
ALTER TABLE "Rfq" ADD COLUMN     "incoterms" "Incoterm"[],
ADD COLUMN     "productId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Bid_rfqId_supplierId_key" ON "Bid"("rfqId", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "Deal_bidId_key" ON "Deal"("bidId");

-- AddForeignKey
ALTER TABLE "Rfq" ADD CONSTRAINT "Rfq_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

