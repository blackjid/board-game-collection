// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

const migrations = path.resolve("prisma/migrations");
const migration = "20261227010302_tighten_collection_and_session_indexes";
const sql = (name: string) => readFileSync(path.join(migrations, name, "migration.sql"), "utf8");

describe("primary collection migration", () => {
  it("allows zero or one primary and any number of ordinary lists", async () => {
    const { prisma, cleanup } = await createTestDb();
    try {
      const lists = prisma.collection;
      await lists.createMany({ data: [{ name: "A" }, { name: "B" }] });
      await expect(lists.create({ data: { name: "Duplicate", isPrimary: true } }))
        .rejects.toMatchObject({ code: "P2002" });

      await lists.updateMany({ where: { isPrimary: true }, data: { isPrimary: false } });
      await lists.create({ data: { name: "New primary", isPrimary: true } });
      await expect(lists.updateMany({ where: { name: "A" }, data: { isPrimary: true } }))
        .rejects.toMatchObject({ code: "P2002" });
    } finally {
      await cleanup();
    }
  });

  it("stops before changing a legacy database with conflicting primaries", () => {
    const db = new DatabaseSync(":memory:");
    try {
      for (const name of readdirSync(migrations).sort()) {
        if (name === migration) break;
        db.exec(sql(name));
      }
      db.exec(`
        INSERT INTO Collection (id, name, isPrimary, updatedAt) VALUES ('other', 'Other', 1, 0);
        INSERT INTO Game (id, name, updatedAt) VALUES ('1', 'One', 0);
        INSERT INTO CollectionGame (id, collectionId, gameId) VALUES ('link', 'other', '1');
      `);
      const before = db.prepare("SELECT * FROM sqlite_schema ORDER BY name").all();
      expect(() => db.exec(sql(migration))).toThrow(/UNIQUE constraint failed: Collection.isPrimary/);
      expect(db.prepare("SELECT * FROM sqlite_schema ORDER BY name").all()).toEqual(before);
      expect(db.prepare("SELECT id FROM Collection WHERE isPrimary = 1").all()).toHaveLength(2);
      expect(db.prepare("SELECT collectionId FROM CollectionGame WHERE id = 'link'").get())
        .toEqual({ collectionId: "other" });
    } finally {
      db.close();
    }
  });
});
