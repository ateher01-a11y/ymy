-- Earlier product slugs, for 301 redirects after URLs became transliterated Russian names.
ALTER TABLE "Product" ADD COLUMN "oldSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[];
CREATE INDEX "Product_oldSlugs_idx" ON "Product" USING GIN ("oldSlugs");
