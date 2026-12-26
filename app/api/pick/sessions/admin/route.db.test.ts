// @vitest-environment node
// Filtered counts and keyset paging against a real throwaway SQLite database.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

vi.unmock("@/lib/prisma");
vi.mock("@/lib/api-auth", () => ({ denyUnlessAdmin: vi.fn() }));

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");

describe("GET /api/pick/sessions/admin against a real database", () => {
  let dir: string;
  let prisma: typeof import("@/lib/prisma").default;
  let route: typeof import("./route");

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "sessions-db-"));
    const url = `file:${path.join(dir, "test.db")}`;
    const db = await new PrismaLibSql({ url }).connect();
    for (const name of readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort()) {
      await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
    await db.dispose();

    vi.stubEnv("DATABASE_URL", url);
    prisma = (await import("@/lib/prisma")).default;
    route = await import("./route");

    const rows = [
      ["solo", "completed"],
      ["solo", "completed"],
      ["solo", "active"],
      ["collaborative", "completed"],
      ["collaborative", "cancelled"],
    ];
    for (const [i, [type, status]] of rows.entries()) {
      await prisma.pickSession.create({
        data: {
          code: `C${i}`,
          type,
          status,
          hostName: "H",
          gameIdsJson: "[]",
          filtersJson: "{}",
          // Two share a date: the id has to break the tie
          createdAt: new Date(Date.UTC(2026, 0, Math.max(i, 1))),
        },
      });
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  const get = async (query = "") =>
    (await route.GET(new NextRequest(`http://localhost/api/pick/sessions/admin?${query}`))).json();

  it.each([
    ["", 5, { solo: 3, collaborative: 2, completed: 3 }],
    ["type=solo", 3, { solo: 3, collaborative: 0, completed: 2 }],
    ["status=completed", 3, { solo: 2, collaborative: 1, completed: 3 }],
    ["type=collaborative&status=active", 0, { solo: 0, collaborative: 0, completed: 0 }],
  ])("counts every match of %j, not just the page", async (query, total, stats) => {
    expect(await get(`${query}&limit=1`)).toMatchObject({ total, stats });
  });

  it("pages through every session once", async () => {
    const codes: string[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const data: { sessions: { code: string }[]; nextCursor: string | null } = await get(
        `limit=2${cursor && `&cursor=${encodeURIComponent(cursor)}`}`
      );
      codes.push(...data.sessions.map((s) => s.code));
      cursor = data.nextCursor;
    }

    expect([...codes].sort()).toEqual(["C0", "C1", "C2", "C3", "C4"]);
  });
});
