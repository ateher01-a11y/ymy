-- Readable URLs for supplier pages and tenders (filled on deploy by prisma/readable-slugs.ts and on creation).
ALTER TABLE "Company" ADD COLUMN "slug" TEXT;
CREATE UNIQUE INDEX "Company_slug_key" ON "Company"("slug");
ALTER TABLE "Rfq" ADD COLUMN "slug" TEXT;
CREATE UNIQUE INDEX "Rfq_slug_key" ON "Rfq"("slug");
