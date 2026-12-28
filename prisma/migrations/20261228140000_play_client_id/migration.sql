-- AlterTable
ALTER TABLE "GamePlay" ADD COLUMN "clientId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "GamePlay_clientId_key" ON "GamePlay"("clientId");
