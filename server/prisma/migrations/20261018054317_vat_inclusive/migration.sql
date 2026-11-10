-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "pricesIncludeVat" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "pricesIncludeVat" BOOLEAN NOT NULL DEFAULT false;
