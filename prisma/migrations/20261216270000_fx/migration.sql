-- AlterTable
ALTER TABLE "CurrencyRate" ADD COLUMN     "source" TEXT,
ADD COLUMN     "spreadPct" DECIMAL(6,3) NOT NULL DEFAULT 0.5;


-- Starting conversion costs (percent, to or from USD); editable in Admin → Currencies.
UPDATE "CurrencyRate" SET "spreadPct" = CASE "quote" WHEN 'USD' THEN 0.1 WHEN 'EUR' THEN 0.2 WHEN 'AED' THEN 0.3 WHEN 'CNY' THEN 0.6 WHEN 'INR' THEN 0.8 WHEN 'TRY' THEN 1.0 WHEN 'RUB' THEN 3.0 ELSE 0.5 END;
