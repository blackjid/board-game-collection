-- AlterTable
ALTER TABLE "PickSession" ADD COLUMN "startedAt" DATETIME;

-- AlterTable
ALTER TABLE "PickSessionPlayer" ADD COLUMN "secretHash" TEXT;
