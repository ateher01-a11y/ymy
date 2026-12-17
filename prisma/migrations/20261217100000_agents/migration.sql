-- AlterTable
ALTER TABLE "ApiKey" ADD COLUMN     "agent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "dailyUsd" DECIMAL(18,2),
ADD COLUMN     "maxOrderUsd" DECIMAL(18,2);

-- CreateTable
CREATE TABLE "AgentAction" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "keyId" TEXT,
    "via" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "input" JSONB,
    "amountUsd" DECIMAL(18,2),
    "status" TEXT NOT NULL DEFAULT 'DONE',
    "reason" TEXT,
    "result" JSONB,
    "client" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentAction_companyId_createdAt_idx" ON "AgentAction"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "AgentAction_status_idx" ON "AgentAction"("status");

-- AddForeignKey
ALTER TABLE "AgentAction" ADD CONSTRAINT "AgentAction_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentAction" ADD CONSTRAINT "AgentAction_keyId_fkey" FOREIGN KEY ("keyId") REFERENCES "ApiKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

