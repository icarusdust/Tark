-- AlterTable
ALTER TABLE "Item" ADD COLUMN     "costCents" INTEGER,
ADD COLUMN     "lowStockAt" DOUBLE PRECISION,
ADD COLUMN     "stockQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "trackStock" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "StockMove" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    "stockAfter" DOUBLE PRECISION NOT NULL,
    "costCents" INTEGER,
    "invoiceId" TEXT,
    "label" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "actor" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMove_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockMove_itemId_createdAt_idx" ON "StockMove"("itemId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockMove_invoiceId_itemId_kind_key" ON "StockMove"("invoiceId", "itemId", "kind");

-- AddForeignKey
ALTER TABLE "StockMove" ADD CONSTRAINT "StockMove_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
