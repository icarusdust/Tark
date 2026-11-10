-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "bankAccounts" JSONB NOT NULL DEFAULT '[]';
