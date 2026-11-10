-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "nextQuoteNumber" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "quotePrefix" TEXT NOT NULL DEFAULT 'Q-';

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "acceptedAt" TIMESTAMP(3),
ADD COLUMN     "decidedBy" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "decisionNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "declinedAt" TIMESTAMP(3),
ADD COLUMN     "prepaidCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "prepayment" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "quoteId" TEXT;

-- CreateIndex
CREATE INDEX "Invoice_quoteId_idx" ON "Invoice"("quoteId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
