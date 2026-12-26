// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type Client } from "@libsql/client";
import { PrismaClient } from "@prisma/client";
import { SafePrismaLibSql } from "./libsql-adapter";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

let db: TestDb;
let other: Client;
let url: string;

beforeAll(async () => {
  db = await createTestDb();
  url = process.env.DATABASE_URL!;
  other = createClient({ url });
});
afterAll(async () => {
  other.close();
  await db.cleanup();
});

/** What another connection can see, i.e. what was really saved */
const saved = async (prefix: string) =>
  Number(
    (await other.execute({ sql: "SELECT count(*) n FROM Player WHERE displayName LIKE ?", args: [`${prefix}%`] }))
      .rows[0].n
  );

describe("writes after SQLITE_BUSY", () => {
  const add = (prisma: Pick<PrismaClient, "player">, displayName: string) =>
    prisma.player.create({ data: { displayName } });

  it.each([
    ["a plain write", (p: PrismaClient) => add(p, "blocked")],
    ["a transaction", (p: PrismaClient) => p.$transaction((tx) => add(tx, "blocked"))],
    ["a transaction that ignores the error", (p: PrismaClient) =>
      p.$transaction(async (tx) => {
        await add(tx, "blocked").catch(() => {});
      })],
  ])("should save later writes after %s fails", async (name, blocked) => {
    const prisma = new PrismaClient({ adapter: new SafePrismaLibSql({ url, timeout: 0 }) });
    const prefix = `${name}:`;
    await add(prisma, `${prefix}before`);

    const lock = await other.transaction("write");
    await expect(blocked(prisma)).rejects.toThrow();
    await lock.rollback();

    await add(prisma, `${prefix}one`);
    await prisma.$transaction((tx) => add(tx, `${prefix}two`));
    await Promise.all([add(prisma, `${prefix}three`), add(prisma, `${prefix}four`)]);

    expect(await saved(prefix)).toBe(5);
    expect(await saved("blocked")).toBe(0);
    await prisma.$disconnect();
  });
});
