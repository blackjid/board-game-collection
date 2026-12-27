-- AlterTable
ALTER TABLE "Collection" ADD COLUMN "heldRemovals" TEXT;
ALTER TABLE "Collection" ADD COLUMN "tracksRemovals" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "CollectionGame" ADD COLUMN "acquisitionDate" DATETIME;
ALTER TABLE "CollectionGame" ADD COLUMN "notes" TEXT;
ALTER TABLE "CollectionGame" ADD COLUMN "removedAt" DATETIME;
