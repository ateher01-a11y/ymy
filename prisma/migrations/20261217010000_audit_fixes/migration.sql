-- CreateEnum
CREATE TYPE "RfqDirection" AS ENUM ('BUY', 'SELL');

-- DropIndex
DROP INDEX "Deal_rfqId_key";

-- AlterTable
ALTER TABLE "Bid" ADD COLUMN     "items" JSONB,
ADD COLUMN     "quantity" DECIMAL(18,3);

-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "acceptedTotal" DECIMAL(18,2),
ADD COLUMN     "commission" DECIMAL(18,2),
ADD COLUMN     "commissionRate" DECIMAL(6,3),
ADD COLUMN     "disputeBy" TEXT,
ADD COLUMN     "insurance" DECIMAL(18,2),
ADD COLUMN     "bankFees" DECIMAL(18,2),
ADD COLUMN     "payout" DECIMAL(18,2),
ADD COLUMN     "refunded" DECIMAL(18,2),
ADD COLUMN     "termsBy" TEXT;

-- AlterTable
ALTER TABLE "DealItem" ADD COLUMN     "accepted" DECIMAL(18,3),
ADD COLUMN     "fromStock" DECIMAL(18,3),
ADD COLUMN     "rfqItemId" TEXT;

-- AlterTable
ALTER TABLE "Rfq" ADD COLUMN     "direction" "RfqDirection" NOT NULL DEFAULT 'BUY';

-- CreateTable
CREATE TABLE "DealChange" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "freight" DECIMAL(18,2),
    "duties" DECIMAL(18,2),
    "insurance" DECIMAL(18,2),
    "bankFees" DECIMAL(18,2),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "DealChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "DealChange_dealId_idx" ON "DealChange"("dealId");

-- CreateIndex
CREATE INDEX "Notification_companyId_readAt_idx" ON "Notification"("companyId", "readAt");

-- CreateIndex
CREATE INDEX "Deal_rfqId_idx" ON "Deal"("rfqId");

-- AddForeignKey
ALTER TABLE "DealChange" ADD CONSTRAINT "DealChange_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

