-- AlterTable
ALTER TABLE "Player" ADD COLUMN "userId" TEXT REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX "Player_userId_key" ON "Player"("userId");
