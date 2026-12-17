-- Full landed cost: special cargo class, other agreed costs, claims period and arbitration forum.
ALTER TABLE "Product" ADD COLUMN "cargoClass" TEXT;
ALTER TABLE "Deal" ADD COLUMN "otherCosts" DECIMAL(18,2);
ALTER TABLE "Deal" ADD COLUMN "claimDays" INTEGER;
ALTER TABLE "Deal" ADD COLUMN "arbitration" TEXT;
ALTER TABLE "DealChange" ADD COLUMN "otherCosts" DECIMAL(18,2);
