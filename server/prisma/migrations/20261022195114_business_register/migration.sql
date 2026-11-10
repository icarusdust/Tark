-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "regCode" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "RegistryCompany" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "search" TEXT NOT NULL,
    "vat" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT '',
    "statusText" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "RegistryCompany_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "RegistrySync" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "importedAt" TIMESTAMP(3) NOT NULL,
    "rows" INTEGER NOT NULL,

    CONSTRAINT "RegistrySync_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RegistryCompany_vat_idx" ON "RegistryCompany"("vat");
