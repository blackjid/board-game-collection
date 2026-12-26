-- RedefineTables
-- foreign_keys must be OFF, otherwise DROP TABLE "GamePlay" cascade-deletes
-- GamePlayPlayer and GamePlayExpansion rows. The pragma is ignored inside a
-- transaction, so it has to come before BEGIN. The explicit transaction (added
-- by hand) keeps a failed migration from leaving the table half-redefined.
PRAGMA foreign_keys=OFF;
BEGIN;
CREATE TABLE "new_GamePlay" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "loggedById" TEXT,
    "playedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "location" TEXT,
    "savedLocationId" TEXT,
    "duration" INTEGER,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GamePlay_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GamePlay_loggedById_fkey" FOREIGN KEY ("loggedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "GamePlay_savedLocationId_fkey" FOREIGN KEY ("savedLocationId") REFERENCES "SavedLocation" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_GamePlay" ("createdAt", "duration", "gameId", "id", "location", "loggedById", "notes", "playedAt", "savedLocationId", "updatedAt") SELECT "createdAt", "duration", "gameId", "id", "location", "loggedById", "notes", "playedAt", "savedLocationId", "updatedAt" FROM "GamePlay";
DROP TABLE "GamePlay";
ALTER TABLE "new_GamePlay" RENAME TO "GamePlay";
CREATE INDEX "GamePlay_gameId_idx" ON "GamePlay"("gameId");
CREATE INDEX "GamePlay_loggedById_idx" ON "GamePlay"("loggedById");
CREATE INDEX "GamePlay_playedAt_idx" ON "GamePlay"("playedAt");
CREATE INDEX "GamePlay_savedLocationId_idx" ON "GamePlay"("savedLocationId");
COMMIT;
PRAGMA foreign_keys=ON;
