import prisma from "@/lib/prisma";
import { expireOldSessions } from "@/lib/pick-sessions";

const SYNC_LOG_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/** Both the import status and the last successful sync are shown even after a long pause. */
async function pruneSyncLogs(now: number) {
  const latest = { orderBy: { syncedAt: "desc" }, select: { id: true } } as const;
  const attempt = await prisma.syncLog.findFirst(latest);
  if (!attempt) return;
  const success = await prisma.syncLog.findFirst({ ...latest, where: { status: "success" } });
  await prisma.syncLog.deleteMany({
    where: {
      syncedAt: { lt: new Date(now - SYNC_LOG_RETENTION_MS) },
      id: { notIn: success ? [attempt.id, success.id] : [attempt.id] },
    },
  });
}

/** Run even on servers that go a long time without a login or a new pick. */
export async function pruneOldRecords(now = Date.now()) {
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
  await expireOldSessions(now);
  await pruneSyncLogs(now);
}
