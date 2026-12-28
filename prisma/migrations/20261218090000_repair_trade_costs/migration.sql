-- Repair: 20261217020000_trade_costs was extended after it had already run on the demo database,
-- so these objects were never created there. Idempotent: does nothing where they already exist.
ALTER TABLE "Deal" ADD COLUMN IF NOT EXISTS "freightFx" JSONB;
ALTER TABLE "DealChange" ADD COLUMN IF NOT EXISTS "freightFx" JSONB;
ALTER TABLE "Rfq" ADD COLUMN IF NOT EXISTS "deliveries" INTEGER;
ALTER TABLE "Rfq" ADD COLUMN IF NOT EXISTS "deliveryEvery" INTEGER;
ALTER TABLE "Rfq" ADD COLUMN IF NOT EXISTS "firstDelivery" TIMESTAMP(3);
CREATE TABLE IF NOT EXISTS "DealShipment" (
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
CREATE INDEX IF NOT EXISTS "DealShipment_dealId_idx" ON "DealShipment"("dealId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DealShipment_dealId_fkey') THEN
    ALTER TABLE "DealShipment" ADD CONSTRAINT "DealShipment_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
