// @vitest-environment node
// Runs against a real SQLite database built from the migrations, so that the
// delete filter and the transaction are exercised for real.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { execSync } from "child_process";
import { readFileSync, rmSync } from "fs";
import path from "path";

const { dir } = vi.hoisted(() => ({ dir: { path: "" } }));

vi.mock("@/lib/auth", () => {
  const admin = async () => ({ id: "admin", role: "admin" });
  return { requireAdmin: admin, requireCollectionManager: admin, requireAuth: admin, getCurrentUser: admin };
});
vi.mock("@/lib/scrape-queue", () => ({ enqueueScrapeMany: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaLibSql } = await import("@prisma/adapter-libsql");
  const { mkdtempSync } = await import("fs");
  const { tmpdir } = await import("os");
  const { join } = await import("path");
  dir.path = mkdtempSync(join(tmpdir(), "bgg-settings-"));
  return {
    default: new PrismaClient({
      adapter: new PrismaLibSql({ url: `file:${dir.path}/test.db` }),
    }),
  };
});
const getCollection = vi.fn();
vi.mock("@/lib/bgg", () => ({ getBggClient: () => ({ getCollection }) }));

import prisma from "@/lib/prisma";
import { getActiveGames } from "@/lib/games";
import { getCollectionWithGames } from "@/lib/collections";
import { BggError } from "@/lib/bgg/errors";
import { PATCH } from "./route";
import { GET as getGames } from "../games/route";
import { GET as getExpansionStats } from "../games/rescrape-expansions/route";

const patch = (body: object) =>
  PATCH(
    new NextRequest("http://localhost/api/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    })
  );

const item = (id: string) => ({ id, name: `Game ${id}`, yearPublished: 2020, isExpansion: false });
const synced = new Date("2025-01-01");

const links = async () =>
  (await prisma.collectionGame.findMany({ orderBy: { gameId: "asc" } })).map(
    (l) => `${l.gameId}:${l.addedBy}`
  );
const collection = () => prisma.collection.findUniqueOrThrow({ where: { id: "col" } });

describe("PATCH /api/settings username changes", () => {
  beforeAll(() => {
    execSync("npx prisma migrate deploy", {
      cwd: path.resolve(__dirname, "../../.."),
      env: { ...process.env, DATABASE_URL: `file:${dir.path}/test.db` },
      stdio: "pipe",
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
    rmSync(dir.path, { recursive: true, force: true });
  });

  beforeEach(async () => {
    getCollection.mockReset();
    await prisma.collectionGame.deleteMany();
    await prisma.collection.deleteMany();
    await prisma.syncLog.deleteMany();
    await prisma.game.deleteMany();
    await prisma.player.deleteMany();
    await prisma.collection.create({
      data: { id: "col", name: "Mine", isPrimary: true, bggUsername: "Alice", lastSyncedAt: synced },
    });
    await prisma.player.create({ data: { id: "p", displayName: "Friend" } });
    for (const id of ["1", "2", "3", "4"]) {
      await prisma.game.create({ data: { id, name: `Game ${id}` } });
    }
    await prisma.collectionGame.createMany({
      data: [
        { collectionId: "col", gameId: "1", addedBy: "sync" },
        { collectionId: "col", gameId: "2", addedBy: "sync" },
        { collectionId: "col", gameId: "3", addedBy: "manual" },
        { collectionId: "col", gameId: "4", addedBy: "sync", contributorId: "p" },
      ],
    });
    await prisma.syncLog.create({
      data: { username: "Alice", gamesFound: 2, status: "success" },
    });
  });

  const untouched = ["1:sync", "2:sync", "3:manual", "4:sync"];

  it.each(["alice", "  Alice  ", "ALICE "])("treats %j as the same account", async (name) => {
    const response = await patch({ bggUsername: name });

    expect(response.status).toBe(200);
    expect(getCollection).not.toHaveBeenCalled();
    expect(await links()).toEqual(untouched);
    expect(await collection()).toMatchObject({
      bggUsername: name.trim(),
      lastSyncedAt: synced,
    });
  });

  it.each(["", "   ", null])("keeps games when the username is cleared with %j", async (name) => {
    await patch({ bggUsername: name });

    // All kept, and no later account's sync can mark them
    expect(await links()).toEqual(["1:manual", "2:manual", "3:manual", "4:manual"]);
    expect(await collection()).toMatchObject({
      bggUsername: null,
      type: "manual",
      lastSyncedAt: null,
    });
    expect(await prisma.syncLog.count()).toBe(1);
  });

  it("applies concurrent first settings updates to one primary collection", async () => {
    await prisma.collection.deleteMany();

    const responses = await Promise.all([
      patch({ collectionName: "Games to Play" }),
      patch({ bggUsername: "NewUser", syncSchedule: "daily" }),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    await expect(prisma.collection.findMany({ where: { isPrimary: true } })).resolves.toEqual([
      expect.objectContaining({ name: "Games to Play", bggUsername: "NewUser", syncSchedule: "daily" }),
    ]);
  });

  it("changes nothing when the new collection cannot be fetched", async () => {
    getCollection.mockRejectedValue(new BggError("BGG_INVALID_USER", "No such user"));

    const response = await patch({ bggUsername: "nobody", collectionName: "Renamed" });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Username not changed. No such user",
      code: "BGG_INVALID_USER",
    });
    expect(await links()).toEqual(untouched);
    expect(await collection()).toMatchObject({
      name: "Mine",
      bggUsername: "Alice",
      lastSyncedAt: synced,
    });
  });

  it("swaps synced games and keeps manual and contributed ones", async () => {
    getCollection.mockResolvedValue({ games: [item("2"), item("5")], complete: true });

    const response = await patch({ bggUsername: " bob " });

    expect(response.status).toBe(200);
    expect(getCollection).toHaveBeenCalledWith("bob");
    expect(await links()).toEqual(["2:sync", "3:manual", "4:sync", "5:sync"]);
    const after = await collection();
    expect(after.bggUsername).toBe("bob");
    expect(after.lastSyncedAt!.getTime()).toBeGreaterThan(synced.getTime());
    expect(await prisma.syncLog.count()).toBe(2);
  });

  it("rolls the whole swap back if the import fails", async () => {
    // The second game has no name, so creating it fails part way through
    getCollection.mockResolvedValue({ games: [item("5"), { ...item("6"), name: null }], complete: true });

    const response = await patch({ bggUsername: "bob" });

    expect(response.status).toBe(500);

    expect(await links()).toEqual(untouched);
    expect((await collection()).bggUsername).toBe("Alice");
    expect(await prisma.game.count()).toBe(4);
  });

  it("refuses to swap to an empty collection while synced games exist", async () => {
    getCollection.mockResolvedValue({ games: [], complete: true });

    const response = await patch({ bggUsername: "bob" });

    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("no owned games");
    expect(await links()).toEqual(untouched);
    expect((await collection()).bggUsername).toBe("Alice");
  });

  it("swaps to an empty collection when there is nothing synced to lose", async () => {
    await prisma.collectionGame.deleteMany({ where: { addedBy: "sync", contributorId: null } });
    getCollection.mockResolvedValue({ games: [], complete: true });

    expect((await patch({ bggUsername: "bob" })).status).toBe(200);
  });

  it("marks only legacy links as synced in the data migration", async () => {
    const legacy = new Date("2025-03-01T10:00:00Z");
    const later = new Date("2025-04-01T10:00:00Z");
    await prisma.collectionGame.deleteMany();
    await prisma.collection.update({ where: { id: "col" }, data: { type: "bgg_sync" } });
    await prisma.collection.create({ data: { id: "list", name: "List" } });
    await prisma.game.updateMany({ data: { createdAt: legacy } });
    await prisma.collectionGame.createMany({
      data: [
        { collectionId: "col", gameId: "1", addedAt: legacy },
        { collectionId: "col", gameId: "2", addedAt: later }, // added by hand
        { collectionId: "col", gameId: "3", addedAt: legacy, contributorId: "p" },
        { collectionId: "list", gameId: "4", addedAt: legacy }, // not a synced collection
      ],
    });

    const sql = readFileSync(
      path.resolve(
        __dirname,
        "../../../prisma/migrations/20261226000002_mark_legacy_synced_links/migration.sql"
      ),
      "utf8"
    ).replace(/^--.*$/gm, "");
    await prisma.$executeRawUnsafe(sql);

    expect(await links()).toEqual(["1:sync", "2:manual", "3:manual", "4:manual"]);
  });

  // SQLite rejects more than ~999 bound parameters in one statement
  describe("with more than 1000 games", () => {
    const ids = Array.from({ length: 1500 }, (_, i) => String(1000 + i));

    beforeEach(async () => {
      await prisma.game.createMany({
        data: ids.map((id) => ({ id, name: `Game ${id}`, isExpansion: true })),
      });
      await prisma.collectionGame.createMany({
        data: ids.map((gameId) => ({ collectionId: "col", gameId, addedBy: "sync" })),
      });
    });

    it("switches account", async () => {
      getCollection.mockResolvedValue({ games: ids.slice(0, 1200).map(item), complete: true });

      const response = await patch({ bggUsername: "bob" });

      expect(response.status).toBe(200);
      // 1200 from bob, plus the manual and contributed games
      expect(await prisma.collectionGame.count()).toBe(1202);
    }, 60_000);

    it("lists the primary collection and expansion stats", async () => {
      await prisma.gameRelationship.createMany({
        data: ids.slice(0, 1100).map((fromGameId) => ({ fromGameId, toGameId: "1", type: "expands" })),
      });

      const games = await getGames(new NextRequest("http://localhost/api/games?active=true"));
      expect((await games.json()).games).toHaveLength(1504);

      const stats = await (await getExpansionStats()).json();
      expect(stats.sampleWithoutBaseGame).toHaveLength(10);
      expect(stats.withoutBaseGame).toBe(400);
    }, 60_000);

    it("builds the collection pages", async () => {
      await prisma.game.updateMany({ data: { lastScraped: new Date() } });

      expect(await getActiveGames()).toHaveLength(1504);
      expect((await getCollectionWithGames("col"))?.games).toHaveLength(1504);
    }, 60_000);
  });
});
