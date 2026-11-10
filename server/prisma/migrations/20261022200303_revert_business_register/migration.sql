/*
  Warnings:

  - You are about to drop the column `regCode` on the `Client` table. All the data in the column will be lost.
  - You are about to drop the `RegistryCompany` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `RegistrySync` table. If the table is not empty, all the data it contains will be lost.

*/
-- AlterTable
ALTER TABLE "Client" DROP COLUMN "regCode";

-- DropTable
DROP TABLE "RegistryCompany";

-- DropTable
DROP TABLE "RegistrySync";
