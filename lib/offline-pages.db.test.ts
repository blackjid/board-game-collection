// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

let db: TestDb;
let getOfflinePages: typeof import("./offline-pages").getOfflinePages;

beforeAll(async () => {
  db = await createTestDb();
  ({ getOfflinePages } = await import("./offline-pages"));
  const { prisma } = db;
  await prisma.game.createMany({
    data: [
      { id: "1", name: "Two pictures", image: "https://x.test/1.jpg", thumbnail: "https://x.test/1s.jpg" },
      { id: "2", name: "Owned before, own cover", image: "https://x.test/2.jpg", thumbnail: "https://x.test/2.jpg", selectedThumbnail: "https://x.test/2b.jpg" },
      { id: "3", name: "In no list" },
      { id: "4", name: "No picture" },
      { id: "5", name: "A friend's game" },
    ],
  });
  await prisma.collection.deleteMany();
  await prisma.collection.create({
    data: { id: "home", name: "Home", isPrimary: true, games: { create: [{ gameId: "1" }, { gameId: "2", removedAt: new Date() }] } },
  });
  await prisma.collection.create({
    data: { id: "l", name: "Party", slug: "party", games: { create: [{ gameId: "1" }, { gameId: "4" }] } },
  });
  await prisma.user.create({ data: { id: "u", email: "u@example.test", passwordHash: "x" } });
  await prisma.gamePlay.create({ data: { gameId: "5", loggedById: "u", playedAt: new Date() } });
  await prisma.player.create({ data: { id: "p", displayName: "Zoe" } });
});
afterAll(() => db.cleanup());

it("names every page of the games, lists and players, once each", async () => {
  const { games, pages } = await getOfflinePages();
  expect(games).toBe(4);
  expect(pages).toEqual(
    expect.arrayContaining(["/", "/plays", "/game/1", "/game/2", "/game/4", "/game/5", "/api/games/1", "/lists/party", "/pick/lists/party", "/api/lists/party/pick", "/players/p"])
  );
  expect(pages).not.toContain("/game/3");
  expect(new Set(pages).size).toBe(pages.length);
});

it("takes the cover shown, and the small picture where that is another one", async () => {
  const { images } = await getOfflinePages();
  const shown = images.map((url) => {
    const { searchParams } = new URL(url, "http://localhost");
    return [searchParams.get("url"), searchParams.get("w")];
  });
  expect(shown.sort()).toEqual([
    ["https://x.test/1.jpg", "640"],
    ["https://x.test/1s.jpg", "256"],
    ["https://x.test/2.jpg", "256"],
    ["https://x.test/2b.jpg", "640"],
  ]);
});
