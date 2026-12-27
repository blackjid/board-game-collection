import prisma from "@/lib/prisma";
import { expireOldSessions } from "@/lib/pick-sessions";

/** Run even on servers that go a long time without a login or a new pick. */
export async function pruneOldRecords(now = Date.now()) {
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
  await expireOldSessions(now);
}
