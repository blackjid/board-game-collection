-- Sync used to overwrite isExpansion with the collection subtype, which wrongly
-- says "boardgame". GameRelationship rows were only written by the scraper for
-- expansions: "fromGameId" is the expansion, "toGameId" the base game.
UPDATE "Game"
SET "isExpansion" = true
WHERE "id" IN (SELECT "fromGameId" FROM "GameRelationship" WHERE "type" = 'expands');
