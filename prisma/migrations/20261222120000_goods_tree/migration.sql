-- The full tree of goods: HS codes, usual unit and the raw materials of each category (additive).
ALTER TABLE "Category" ADD COLUMN "hsCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "unit" TEXT,
ADD COLUMN "madeFrom" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "Category_parentId_idx" ON "Category"("parentId");
