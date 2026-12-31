-- AlterTable
ALTER TABLE "Chat" ADD COLUMN "gameId" TEXT REFERENCES "Game" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "Chat_gameId_idx" ON "Chat"("gameId");
