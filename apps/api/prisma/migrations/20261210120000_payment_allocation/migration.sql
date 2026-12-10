-- Additive: per-head payment allocations (separate property / water / drainage /
-- penalty ledgers). Existing payments are not rewritten; without allocation rows
-- they are applied in a fixed head order by the ledger (apps/api/src/tax/tax-ledger.ts).

-- CreateEnum
CREATE TYPE "TaxHead" AS ENUM ('PROPERTY_TAX', 'WATER_TAX', 'DRAINAGE_TAX', 'PENALTY');

-- CreateTable
CREATE TABLE "payment_allocation" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "assessmentYearId" TEXT NOT NULL,
    "head" "TaxHead" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_allocation_assessmentYearId_head_idx" ON "payment_allocation"("assessmentYearId", "head");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocation_paymentId_assessmentYearId_head_key" ON "payment_allocation"("paymentId", "assessmentYearId", "head");

-- AddForeignKey
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_assessmentYearId_fkey" FOREIGN KEY ("assessmentYearId") REFERENCES "reference_entry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
