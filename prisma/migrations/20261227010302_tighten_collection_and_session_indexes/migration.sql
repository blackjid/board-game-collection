-- Run first. If legacy data has multiple primaries, stop before making any
-- changes. An admin must choose which collection represents ownership.
CREATE UNIQUE INDEX "Collection_one_primary" ON "Collection"("isPrimary")
WHERE "isPrimary" = 1;

-- Each column is already the first (or only) column of a unique index.
DROP INDEX "Collection_shareToken_idx";
DROP INDEX "CollectionGame_collectionId_idx";
DROP INDEX "GamePlayExpansion_playId_idx";
DROP INDEX "GameRelationship_fromGameId_idx";
DROP INDEX "PickSession_code_idx";
DROP INDEX "PickSessionVote_sessionId_idx";

-- Settings moved to Collection in 20251228000000. Only id and updatedAt remain.
DROP TABLE "Settings";

CREATE INDEX "Session_userId_idx" ON "Session"("userId");
