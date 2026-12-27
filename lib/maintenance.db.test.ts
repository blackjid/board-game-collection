// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

let db: TestDb;
let pruneOldRecords: typeof import("@/lib/maintenance").pruneOldRecords;

beforeAll(async () => {
  db = await createTestDb();
  ({ pruneOldRecords } = await import("@/lib/maintenance"));
});
afterAll(() => db.cleanup());

const now = Date.UTC(2026, 11, 1);
const daysAgo = (days: number) => new Date(now - days * 86_400_000);

it("prunes expired logins and abandoned picks", async () => {
  const { user, session, pickSession } = db.prisma;
  await user.create({
    data: {
      email: "test@example.com",
      passwordHash: "unused",
      sessions: { create: [
        { id: "expired", expiresAt: daysAgo(1) },
        { id: "current", expiresAt: daysAgo(-1) },
      ] },
    },
  });
  const pick = { hostName: "Host", filtersJson: "{}", gameIdsJson: "[]", createdAt: daysAgo(60) };
  await pickSession.createMany({ data: [
    { ...pick, code: "OLD" },
    { ...pick, code: "FINISH", status: "completed" },
    { ...pick, code: "RECENT", startedAt: daysAgo(1) },
  ] });

  await pruneOldRecords(now);
  expect(await session.findMany({ select: { id: true } })).toEqual([{ id: "current" }]);
  expect((await pickSession.findMany()).map((s) => s.code).sort()).toEqual(["FINISH", "RECENT"]);
});
