-- Track failed syncs so the scheduler can back off and the UI can say why
ALTER TABLE "Collection" ADD COLUMN "lastAttemptAt" DATETIME;
ALTER TABLE "Collection" ADD COLUMN "nextAttemptAt" DATETIME;
ALTER TABLE "Collection" ADD COLUMN "syncFailureCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SyncLog" ADD COLUMN "error" TEXT;
