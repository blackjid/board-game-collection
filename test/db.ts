// A throwaway SQLite database with all migrations applied, for *.db.test.ts.
// Callers need vi.unmock("@/lib/prisma").
import { vi } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");

export async function createTestDb() {
  const dir = mkdtempSync(path.join(tmpdir(), "test-db-"));
  const url = `file:${path.join(dir, "test.db")}`;

  const connection = await new PrismaLibSql({ url }).connect();
  for (const name of readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort()) {
    await connection.executeScript(
      readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8")
    );
  }
  await connection.dispose();

  vi.stubEnv("DATABASE_URL", url);
  const prisma = (await import("@/lib/prisma")).default;

  return {
    prisma,
    async cleanup() {
      await prisma.$disconnect();
      vi.unstubAllEnvs();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;
