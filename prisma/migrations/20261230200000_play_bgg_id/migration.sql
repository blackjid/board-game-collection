-- AlterTable
ALTER TABLE "GamePlay" ADD COLUMN "bggPlayId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "GamePlay_bggPlayId_key" ON "GamePlay"("bggPlayId");
