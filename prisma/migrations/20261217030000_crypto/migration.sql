-- Crypto rates per 1 USD are tiny (BTC ~0.00001): keep 12 decimals.
ALTER TABLE "CurrencyRate" ALTER COLUMN "perUsd" SET DATA TYPE DECIMAL(24,12);
