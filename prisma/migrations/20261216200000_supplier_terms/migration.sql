-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "awards" TEXT[],
ADD COLUMN     "deferDays" INTEGER,
ADD COLUMN     "deliveryCost" TEXT,
ADD COLUMN     "deliveryDays" INTEGER[],
ADD COLUMN     "deliveryRegions" TEXT[],
ADD COLUMN     "discounts" JSONB,
ADD COLUMN     "freeDeliveryFrom" DECIMAL(18,2),
ADD COLUMN     "inventorySystem" TEXT,
ADD COLUMN     "minOrder" DECIMAL(18,2),
ADD COLUMN     "orderCutoff" TEXT,
ADD COLUMN     "orderDays" INTEGER[],
ADD COLUMN     "paymentMethods" TEXT[],
ADD COLUMN     "priceFileUrl" TEXT,
ADD COLUMN     "regularOffer" TEXT,
ADD COLUMN     "returnPolicy" TEXT,
ADD COLUMN     "termsCurrency" TEXT;

-- CreateTable
CREATE TABLE "ProductReview" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT,
    "score" INTEGER NOT NULL,
    "text" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductReview_productId_idx" ON "ProductReview"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductReview_productId_companyId_key" ON "ProductReview"("productId", "companyId");

-- AddForeignKey
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

