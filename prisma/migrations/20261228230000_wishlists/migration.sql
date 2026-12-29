-- Written by hand: Prisma would rebuild the table and lose the partial index
-- "Collection_one_primary"
ALTER TABLE "Collection" ADD COLUMN "isWishlist" BOOLEAN NOT NULL DEFAULT false;
