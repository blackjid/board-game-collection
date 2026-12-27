-- AlterTable
ALTER TABLE "GamePlay" ADD COLUMN "outcome" TEXT;

-- AlterTable
ALTER TABLE "GamePlayPlayer" ADD COLUMN "score" REAL;
ALTER TABLE "GamePlayPlayer" ADD COLUMN "team" TEXT;
