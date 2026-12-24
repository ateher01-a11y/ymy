-- CreateTable
CREATE TABLE "ProducerItem" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lang" TEXT,
    "brand" TEXT,
    "sku" TEXT,
    "attributes" JSONB NOT NULL,
    "price" DECIMAL(18,4),
    "currency" TEXT,
    "unit" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "seenAt" DATE NOT NULL,
    "search" TEXT NOT NULL,
    "rank" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ProducerItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemRequest" (
    "id" TEXT NOT NULL,
    "itemId" TEXT,
    "producerId" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "wants" TEXT[],
    "name" TEXT NOT NULL,
    "company" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "quantity" TEXT,
    "city" TEXT,
    "message" TEXT,
    "lang" TEXT NOT NULL DEFAULT 'en',
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ItemRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProducerItem_key_key" ON "ProducerItem"("key");

-- CreateIndex
CREATE UNIQUE INDEX "ProducerItem_slug_key" ON "ProducerItem"("slug");

-- CreateIndex
CREATE INDEX "ProducerItem_categoryId_rank_idx" ON "ProducerItem"("categoryId", "rank");

-- CreateIndex
CREATE INDEX "ProducerItem_producerId_idx" ON "ProducerItem"("producerId");

-- CreateIndex
CREATE INDEX "ProducerItem_rank_key_idx" ON "ProducerItem"("rank", "key");

-- CreateIndex
CREATE INDEX "ItemRequest_status_createdAt_idx" ON "ItemRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ItemRequest_producerId_idx" ON "ItemRequest"("producerId");

-- AddForeignKey
ALTER TABLE "ProducerItem" ADD CONSTRAINT "ProducerItem_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "Producer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProducerItem" ADD CONSTRAINT "ProducerItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemRequest" ADD CONSTRAINT "ItemRequest_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ProducerItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemRequest" ADD CONSTRAINT "ItemRequest_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "Producer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

