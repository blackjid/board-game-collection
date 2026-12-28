// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");
const session = vi.hoisted(() => ({ userId: "ana" }));
vi.mock("@/lib/auth", () => ({
  requireAuth: async () => ({ id: session.userId, role: "user" }),
  getCurrentUser: async () => ({ id: session.userId, role: "user" }),
}));

let db: TestDb;
let POST: typeof import("@/app/api/plays/route").POST;

beforeAll(async () => {
  db = await createTestDb();
  ({ POST } = await import("@/app/api/plays/route"));
  await db.prisma.user.createMany({
    data: ["ana", "ben"].map((id) => ({ id, email: `${id}@example.test`, passwordHash: "x" })),
  });
  await db.prisma.game.create({ data: { id: "1", name: "One" } });
});
afterAll(() => db.cleanup());
beforeEach(async () => {
  session.userId = "ana";
  await db.prisma.gamePlay.deleteMany();
  await db.prisma.pickSession.deleteMany();
});

const log = async (body: object = {}) => {
  const response = await POST(
    new NextRequest("http://localhost/api/plays", {
      method: "POST",
      body: JSON.stringify({ gameId: "1", clientId: "c1", loggedBy: "ana", players: [{ name: "Zoe", track: true }], ...body }),
    })
  );
  return { status: response.status, ...(await response.json()) };
};

it("saves a play once however often it is sent, also at the same time", async () => {
  const answers = await Promise.all([log(), log(), log()]);
  answers.push(await log());

  expect(new Set(answers.map((a) => a.play?.id)).size).toBe(1);
  expect(answers.map((a) => a.repeated).filter((repeated) => !repeated)).toHaveLength(1);
  expect(await db.prisma.gamePlay.count()).toBe(1);
  expect(await db.prisma.player.count({ where: { displayName: "Zoe" } })).toBe(1);

  expect((await log({ clientId: "c2" })).status).toBe(201);
  expect(await db.prisma.gamePlay.count()).toBe(2);
});

it("takes a repeated play of a pick session for the same one", async () => {
  await db.prisma.pickSession.create({
    data: { code: "ABCD", status: "completed", gameIdsJson: "[\"1\"]", filtersJson: "{}", hostName: "Ana" },
  });
  expect(await log({ sessionCode: "ABCD" })).toMatchObject({ status: 201, repeated: false });
  expect(await log({ sessionCode: "ABCD" })).toMatchObject({ status: 200, repeated: true });
  expect(await log({ sessionCode: "ABCD", clientId: "other" })).toMatchObject({ status: 409 });
});

it("does not log a play as whoever is signed in now", async () => {
  session.userId = "ben";
  expect(await log()).toMatchObject({ status: 401 });
  expect(await db.prisma.gamePlay.count()).toBe(0);
});

it("does not hand out a play somebody else logged under the same id", async () => {
  await log();
  session.userId = "ben";
  expect(await log({ loggedBy: "ben" })).toMatchObject({ status: 409 });
});
