-- A play can remember the group pick session it was logged from, so that the
-- same game is not logged twice from one session
ALTER TABLE "GamePlay" ADD COLUMN "pickSessionId" TEXT REFERENCES "PickSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX "GamePlay_pickSessionId_gameId_key" ON "GamePlay"("pickSessionId", "gameId");
