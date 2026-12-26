-- Migration 20251228000000 linked every synced game as "manual", with
-- "addedAt" copied from the game's "createdAt". Mark those as synced, once, so
-- that a later BGG username change can tell them from games added by hand.
UPDATE "CollectionGame"
SET "addedBy" = 'sync'
WHERE "addedBy" = 'manual'
  AND "contributorId" IS NULL
  AND "collectionId" IN (SELECT "id" FROM "Collection" WHERE "type" = 'bgg_sync')
  AND "addedAt" = (SELECT "createdAt" FROM "Game" WHERE "Game"."id" = "CollectionGame"."gameId");
