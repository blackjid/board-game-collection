// @vitest-environment node
// Large collections, against a real SQLite database built from the migrations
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
import prisma from "@/lib/prisma";
import { getActiveGames } from "@/lib/games";
import { getCollectionWithGames } from "@/lib/collections";
import { GET as getGames } from "@/app/api/games/route";
import { GET as getExpansionStats } from "@/app/api/games/rescrape-expansions/route";

const links = async () =>
  (await prisma.collectionGame.findMany({ orderBy: { gameId: "asc" } })).map(
    (l) => `${l.gameId}:${l.addedBy}`
  );
describe("large collections", () => {
  beforeAll(() => {
    execSync("npx prisma migrate deploy", {
      cwd: path.resolve(__dirname, ".."),
      env: { ...process.env, DATABASE_URL: `file:${dir.path}/test.db` },
      stdio: "pipe",
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
    rmSync(dir.path, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await prisma.collectionGame.deleteMany();
    await prisma.collection.deleteMany();
    await prisma.game.deleteMany();
    await prisma.player.deleteMany();
    await prisma.collection.create({
      data: { id: "col", name: "Mine", isPrimary: true },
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
        "../prisma/migrations/20261226000002_mark_legacy_synced_links/migration.sql"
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
