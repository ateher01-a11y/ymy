-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "approvalLimit" DECIMAL(18,2),
ADD COLUMN     "auditAt" TIMESTAMP(3),
ADD COLUMN     "auditBy" TEXT,
ADD COLUMN     "auditReportUrl" TEXT,
ADD COLUMN     "budgetCurrency" TEXT,
ADD COLUMN     "budgetMonthly" DECIMAL(18,2),
ADD COLUMN     "plan" TEXT,
ADD COLUMN     "tourUrl" TEXT,
ADD COLUMN     "verifyLevel" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "videoUrl" TEXT;

-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "approval" TEXT,
ADD COLUMN     "approvalBy" TEXT;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "spendLimit" DECIMAL(18,2);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "contextType" TEXT,
    "contextId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationMember" (
    "conversationId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3),

    CONSTRAINT "ConversationMember_pkey" PRIMARY KEY ("conversationId","companyId")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "lang" TEXT,
    "translations" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingEvent" (
    "id" TEXT NOT NULL,
    "dealId" TEXT,
    "ref" TEXT NOT NULL,
    "mode" TEXT,
    "status" TEXT NOT NULL,
    "location" TEXT,
    "lat" DOUBLE PRECISION,
    "lon" DOUBLE PRECISION,
    "eta" TIMESTAMP(3),
    "note" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InsurancePolicy" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "insurer" TEXT NOT NULL,
    "sumInsured" DECIMAL(18,2) NOT NULL,
    "premium" DECIMAL(18,2) NOT NULL,
    "ratePct" DECIMAL(6,3) NOT NULL,
    "currency" TEXT NOT NULL,
    "mode" TEXT,
    "route" TEXT,
    "clauses" TEXT NOT NULL DEFAULT 'ICC(A)',
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "sandbox" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InsurancePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FreightTender" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "dealId" TEXT,
    "origin" TEXT NOT NULL,
    "originCountry" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "destCountry" TEXT NOT NULL,
    "cargo" TEXT NOT NULL,
    "weightT" DECIMAL(14,3),
    "volumeM3" DECIMAL(14,3),
    "containers" INTEGER,
    "mode" TEXT,
    "readyDate" TIMESTAMP(3),
    "deadline" TIMESTAMP(3) NOT NULL,
    "currency" TEXT NOT NULL,
    "maxPrice" DECIMAL(18,2),
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "awardedBidId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FreightTender_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FreightBid" (
    "id" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "carrierId" TEXT NOT NULL,
    "price" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "transitDays" INTEGER NOT NULL,
    "mode" TEXT NOT NULL,
    "validDays" INTEGER NOT NULL DEFAULT 7,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FreightBid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceRequest" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "termDays" INTEGER,
    "dealId" TEXT,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "decision" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseList" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSearch" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "lastCount" INTEGER NOT NULL DEFAULT 0,
    "lastRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceAlert" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "targetPrice" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "firedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FreightIndexPoint" (
    "id" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "week" TIMESTAMP(3) NOT NULL,
    "usd" DECIMAL(18,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "sample" INTEGER NOT NULL,

    CONSTRAINT "FreightIndexPoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Conversation_contextType_contextId_idx" ON "Conversation"("contextType", "contextId");

-- CreateIndex
CREATE INDEX "ConversationMember_companyId_idx" ON "ConversationMember"("companyId");

-- CreateIndex
CREATE INDEX "ChatMessage_conversationId_createdAt_idx" ON "ChatMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "TrackingEvent_ref_idx" ON "TrackingEvent"("ref");

-- CreateIndex
CREATE INDEX "TrackingEvent_dealId_createdAt_idx" ON "TrackingEvent"("dealId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "InsurancePolicy_number_key" ON "InsurancePolicy"("number");

-- CreateIndex
CREATE INDEX "InsurancePolicy_dealId_idx" ON "InsurancePolicy"("dealId");

-- CreateIndex
CREATE UNIQUE INDEX "FreightTender_awardedBidId_key" ON "FreightTender"("awardedBidId");

-- CreateIndex
CREATE INDEX "FreightTender_status_deadline_idx" ON "FreightTender"("status", "deadline");

-- CreateIndex
CREATE INDEX "FreightTender_originCountry_destCountry_idx" ON "FreightTender"("originCountry", "destCountry");

-- CreateIndex
CREATE UNIQUE INDEX "FreightBid_tenderId_carrierId_key" ON "FreightBid"("tenderId", "carrierId");

-- CreateIndex
CREATE INDEX "FinanceRequest_status_idx" ON "FinanceRequest"("status");

-- CreateIndex
CREATE INDEX "FinanceRequest_companyId_idx" ON "FinanceRequest"("companyId");

-- CreateIndex
CREATE INDEX "PurchaseList_companyId_idx" ON "PurchaseList"("companyId");

-- CreateIndex
CREATE INDEX "SavedSearch_companyId_idx" ON "SavedSearch"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "PriceAlert_companyId_productId_key" ON "PriceAlert"("companyId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "FreightIndexPoint_lane_week_key" ON "FreightIndexPoint"("lane", "week");

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingEvent" ADD CONSTRAINT "TrackingEvent_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsurancePolicy" ADD CONSTRAINT "InsurancePolicy_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FreightTender" ADD CONSTRAINT "FreightTender_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FreightTender" ADD CONSTRAINT "FreightTender_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FreightTender" ADD CONSTRAINT "FreightTender_awardedBidId_fkey" FOREIGN KEY ("awardedBidId") REFERENCES "FreightBid"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FreightBid" ADD CONSTRAINT "FreightBid_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "FreightTender"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FreightBid" ADD CONSTRAINT "FreightBid_carrierId_fkey" FOREIGN KEY ("carrierId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceRequest" ADD CONSTRAINT "FinanceRequest_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseList" ADD CONSTRAINT "PurchaseList_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

