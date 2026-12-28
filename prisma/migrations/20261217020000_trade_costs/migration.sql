-- Full landed cost: special cargo class, other agreed costs, claims period and arbitration forum.
ALTER TABLE "Product" ADD COLUMN "cargoClass" TEXT;
ALTER TABLE "Deal" ADD COLUMN "otherCosts" DECIMAL(18,2);
ALTER TABLE "Deal" ADD COLUMN "claimDays" INTEGER;
ALTER TABLE "Deal" ADD COLUMN "arbitration" TEXT;
ALTER TABLE "DealChange" ADD COLUMN "otherCosts" DECIMAL(18,2);
ALTER TABLE "Deal" ADD COLUMN "freightFx" JSONB;
ALTER TABLE "DealChange" ADD COLUMN "freightFx" JSONB;
-- Long-term contracts: delivery schedule on the lot, shipments in the deal.
ALTER TABLE "Rfq" ADD COLUMN "deliveries" INTEGER;
ALTER TABLE "Rfq" ADD COLUMN "deliveryEvery" INTEGER;
ALTER TABLE "Rfq" ADD COLUMN "firstDelivery" TIMESTAMP(3);
CREATE TABLE "DealShipment" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "shippedAt" TIMESTAMP(3),
    "accepted" DECIMAL(18,3),
    "acceptedAt" TIMESTAMP(3),
    CONSTRAINT "DealShipment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DealShipment_dealId_idx" ON "DealShipment"("dealId");
ALTER TABLE "DealShipment" ADD CONSTRAINT "DealShipment_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
