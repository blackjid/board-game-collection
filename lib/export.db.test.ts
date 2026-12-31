// @vitest-environment node
// Exports and the database backup against a real throwaway SQLite database, with
// the real lib/auth: only the cookie is faked.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { chmodSync, chownSync, existsSync, linkSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync, statSync, symlinkSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { NextRequest } from "next/server";

const { cookie } = vi.hoisted(() => ({ cookie: { value: undefined as string | undefined } }));

vi.unmock("@/lib/prisma");
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie.value ? { value: cookie.value } : undefined),
    set: vi.fn(),
    delete: vi.fn(),
  }),
}));

const PLAYS = 1500; // more than a page, and than SQLite's bound parameters
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const FAR = Date.parse("2100-01-01");

const SEED = `
  INSERT INTO User(id,email,passwordHash,role,updatedAt) VALUES
    ('admin','admin@example.test','pw-hash-admin','admin',0),
    ('member','member@example.test','pw-hash-member','user',0);
  INSERT INTO Session(id,userId,expiresAt) VALUES
    ('${hash("admin-token")}','admin',${FAR}),('${hash("member-token")}','member',${FAR});
  INSERT INTO Chat(id,userId,title) VALUES('chat','member','chat-title-secret');
  INSERT INTO ChatMessage(id,chatId,position,role,text) VALUES('m','chat',0,'user','chat-text-secret');
  UPDATE Collection SET id='primary', name='Shelf' WHERE isPrimary=1;
  INSERT INTO Collection(id,name,isPrimary,isPublic,shareToken,type,updatedAt) VALUES
    ('secret','Secret list',0,0,'share-secret','manual',0);
  INSERT INTO Game(id,name,yearPublished,minPlayers,maxPlayers,minPlaytime,maxPlaytime,weight,rating,isExpansion,updatedAt) VALUES
    ('10','Árbol, the game',1999,2,4,30,60,2.5,7.1,0,0),
    ('11','=Expansion',NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,0),
    ('12','Hidden gem',2001,1,1,10,10,1,6,0,0),
    ('13','In no list',2002,1,1,10,10,1,6,0,0),
    ('14','Sold game',2003,1,1,10,10,1,6,0,0);
  INSERT INTO CollectionGame(id,collectionId,gameId) VALUES
    ('1','primary','10'),('2','secret','10'),('3','primary','11'),('4','secret','12');
  INSERT INTO CollectionGame(id,collectionId,gameId,removedAt,acquisitionDate,notes) VALUES
    ('5','primary','14',${FAR},${Date.parse("2019-03-02")},'=1+1; sold to "Sam"'),
    ('6','secret','14',NULL,NULL,'not the primary record');
  INSERT INTO Player(id,displayName,firstName,lastName,updatedAt) VALUES('pl','Zoë','First','Last',0);
  INSERT INTO SavedLocation(id,name,latitude,longitude,updatedAt) VALUES('loc','Club',12.3456,65.4321,0);
  INSERT INTO GamePlay(id,gameId,loggedById,playedAt,savedLocationId,duration,notes,updatedAt)
    VALUES('first','12','member',${Date.parse("2020-05-04T12:00:00Z")},'loc',45,'@note "x"',0);
  INSERT INTO GamePlayPlayer(id,playId,name,playerId,isWinner,createdAt) VALUES
    ('a','first','old name','pl',1,0),('b','first','Guest',NULL,0,1);
  INSERT INTO GamePlayExpansion(id,playId,gameId) VALUES('x','first','11');
  UPDATE GamePlay SET outcome='team' WHERE id='first';
  UPDATE GamePlayPlayer SET score=-1.5, team='A' WHERE id='a';
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < ${PLAYS - 1})
  INSERT INTO GamePlay(id,gameId,playedAt,updatedAt)
    SELECT 'p'||i,'10',${Date.parse("2021-01-01T12:00:00Z")}+i*1000,0 FROM n;
  INSERT INTO GamePlayPlayer(id,playId,name) SELECT 'gp'||id,id,'Regular' FROM GamePlay WHERE id <> 'first';
`;

let dir: string;
let file: string;
let prisma: typeof import("./prisma").default;
let plays: typeof import("@/app/api/export/plays/route");
let collection: typeof import("@/app/api/export/collection/route");
let backup: typeof import("@/app/api/export/backup/route");
let ready: typeof import("@/app/api/ready/route");
let removeStaleCopies: typeof import("./backup").removeStaleCopies;
let STALL_MS: number;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "export-db-"));
  file = path.join(dir, "test.db");
  const url = `file:${file}`;
  const migrations = path.resolve(process.cwd(), "prisma/migrations");

  const db = await new PrismaLibSql({ url }).connect();
  for (const name of readdirSync(migrations).filter((m) => !m.endsWith(".toml")).sort()) {
    await db.executeScript(readFileSync(path.join(migrations, name, "migration.sql"), "utf8"));
  }
  await db.executeScript(SEED);
  await db.dispose();

  vi.stubEnv("DATABASE_URL", url);
  vi.stubEnv("DATA_PATH", dir);
  prisma = (await import("./prisma")).default;
  plays = await import("@/app/api/export/plays/route");
  collection = await import("@/app/api/export/collection/route");
  backup = await import("@/app/api/export/backup/route");
  ready = await import("@/app/api/ready/route");
  ({ removeStaleCopies, STALL_MS } = await import("./backup"));
}, 30000);

afterAll(async () => {
  await prisma.$disconnect();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  cookie.value = "member-token";
});

const get = (route: typeof plays, format: string, headers?: Record<string, string>) =>
  route.GET(new NextRequest(`http://localhost/api/export/x?format=${format}`, { headers }));

const post = (headers: Record<string, string> = { "sec-fetch-site": "same-origin" }, signal?: AbortSignal) =>
  backup.POST(new NextRequest("http://localhost/api/export/backup", { method: "POST", headers, signal }));

describe("play export", () => {
  it("should hold every play with its details, as JSON", async () => {
    const response = await get(plays, "json");
    const body = await response.json();

    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="board-games-plays-\d{4}-\d{2}-\d{2}\.json"$/
    );
    expect(body).toMatchObject({ version: 1, type: "plays" });
    expect(body.plays).toHaveLength(PLAYS);
    expect(body.plays[0]).toEqual({
      id: "first",
      playedAt: "2020-05-04T12:00:00.000Z",
      game: { bggId: "12", name: "Hidden gem" },
      outcome: "team",
      players: [
        { name: "Zoë", isWinner: true, isGuest: false, score: -1.5, team: "A" },
        { name: "Guest", isWinner: false, isGuest: true, score: null, team: null },
      ],
      location: "Club",
      durationMinutes: 45,
      notes: '@note "x"',
      expansions: [{ bggId: "11", name: "=Expansion" }],
    });
  });

  it("should write the same as CSV, with formulas defused", async () => {
    const response = await get(plays, "csv");
    const bytes = Buffer.from(await response.arrayBuffer());
    const lines = bytes.toString("utf8").split("\r\n");

    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(lines).toHaveLength(PLAYS + 2);
    expect(lines[1]).toBe(
      '2020-05-04,Hidden gem,12,Zoë; Guest,Zoë,Guest,Club,45,"\'@note ""x""",\'=Expansion,team,Zoë: -1.5,Zoë: A'
    );
  });
});

describe("collection export", () => {
  it("should hold every listed game with its lists, private ones included", async () => {
    const body = await (await get(collection, "json")).json();

    expect(body.games.map((g: { bggId: string }) => g.bggId)).toEqual(["11", "10", "12", "14"]);
    expect(body.games[1]).toEqual({
      bggId: "10",
      name: "Árbol, the game",
      yearPublished: 1999,
      isExpansion: false,
      minPlayers: 2,
      maxPlayers: 4,
      minPlaytime: 30,
      maxPlaytime: 60,
      weight: 2.5,
      rating: 7.1,
      lists: ["Secret list", "Shelf"],
      previouslyOwned: false,
      acquisitionDate: null,
      notes: null,
      lentTo: null,
      lentAt: null,
    });
  });

  it("should keep a sold game, with its record and only the lists that have it", async () => {
    const body = await (await get(collection, "json")).json();

    expect(body.games[3]).toMatchObject({
      bggId: "14",
      lists: ["Secret list"],
      previouslyOwned: true,
      acquisitionDate: "2019-03-02",
      notes: '=1+1; sold to "Sam"',
      lentTo: null,
      lentAt: null,
    });
  });

  it("should defuse a formula in the notes", async () => {
    const text = await (await get(collection, "csv")).text();

    expect(text).toContain(`Secret list,true,2019-03-02,"'=1+1; sold to ""Sam""",,\r\n`);
  });

  it("should write CSV", async () => {
    const text = await (await get(collection, "csv")).text();

    expect(text).toContain('10,"Árbol, the game",1999,false,2,4,30,60,2.5,7.1,Secret list; Shelf,false,,,,\r\n');
  });

  it("should write CSV for a decimal-comma locale", async () => {
    const response = await collection.GET(
      new NextRequest("http://localhost/api/export/x?format=csv&separator=semicolon")
    );

    expect(await response.text()).toContain(
      '10;Árbol, the game;1999;false;2;4;30;60;2,5;7,1;"Secret list; Shelf";false;;;;\r\n'
    );
  });

  it("should refuse an unknown separator", async () => {
    const response = await collection.GET(
      new NextRequest("http://localhost/api/export/x?separator=tab")
    );

    expect(response.status).toBe(400);
  });

  it("should leave out share tokens, emails and coordinates", async () => {
    const all =
      (await (await get(collection, "json")).text()) + (await (await get(plays, "json")).text());

    for (const secret of ["share-secret", "example.test", "pw-hash", "12.3456", "65.4321"]) {
      expect(all).not.toContain(secret);
    }
  });
});

describe("a large collection", () => {
  it("should hold more games than one query can bind", async () => {
    await prisma.$executeRawUnsafe(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < ${PLAYS})
      INSERT INTO Game(id,name,updatedAt) SELECT 'g'||i,'Zz '||i,0 FROM n`);
    await prisma.$executeRawUnsafe(`
      INSERT INTO CollectionGame(id,collectionId,gameId) SELECT 'c'||id,'primary',id FROM Game WHERE id LIKE 'g%'`);

    const body = await (await get(collection, "json")).json();

    expect(body.games).toHaveLength(PLAYS + 4);
    expect(body.games.at(-1).lists).toEqual(["Shelf"]);
  });
});

describe("who may export", () => {
  it.each([undefined, "bogus"])("should give a visitor with cookie %s nothing", async (value) => {
    cookie.value = value;

    for (const response of [await get(plays, "csv"), await get(collection, "json"), await post()]) {
      expect(response.status).toBe(401);
      expect(await response.text()).not.toMatch(/Hidden|Secret|Zo/);
    }
  });

  it("should refuse another site's link", async () => {
    const response = await get(plays, "csv", { "sec-fetch-site": "cross-site" });

    expect(response.status).toBe(403);
  });

  it("should refuse an unknown format", async () => {
    expect((await get(plays, "xml")).status).toBe(400);
  });
});

describe("database backup", () => {
  let dataDir: string;
  let staging: string;

  beforeEach(() => {
    cookie.value = "admin-token";
    dataDir = mkdtempSync(path.join(dir, "backup-data-"));
    staging = path.join(dataDir, ".board-game-geek-backup");
    vi.stubEnv("DATA_PATH", dataDir);
  });

  afterEach(() => {
    vi.stubEnv("DATA_PATH", dir);
    rmSync(dataDir, { recursive: true, force: true });
  });

  const leftovers = () => readdirSync(staging).filter((name) => name.startsWith("backup-export-"));

  function stagedCopy(name: string) {
    const copy = path.join(staging, `backup-export-${name}`);
    mkdirSync(copy, { recursive: true, mode: 0o700 });
    return copy;
  }

  it("should be for admins only", async () => {
    cookie.value = "member-token";

    expect((await post()).status).toBe(403);
  });

  it("should refuse a cross-site post", async () => {
    expect((await post({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post({ origin: "http://evil.test", host: "localhost" })).status).toBe(403);
    expect((await post({})).status).toBe(403);
  });

  it("should preserve unrelated entries in the data directory", async () => {
    const unrelated = path.join(dataDir, "backup-export-personal.db");
    writeFileSync(unrelated, "keep this file");

    const response = await post();
    expect(response.status).toBe(200);
    await response.body!.cancel();
    expect(readFileSync(unrelated, "utf8")).toBe("keep this file");
  });

  it.each([
    { name: "2770", mode: 0o2770 },
    { name: "2775", mode: 0o2775 },
  ])("should stage privately on a data mount writable by the app group (mode $name)", async ({ mode }) => {
    chownSync(dataDir, statSync(dataDir).uid, process.getegid!());
    chmodSync(dataDir, mode);

    const response = await post();
    expect(response.status).toBe(200);
    await response.body!.cancel();
    expect(statSync(staging).mode & 0o777).toBe(0o700);
    expect(leftovers()).toEqual([]);
  });

  it("should refuse non-sticky data mounts writable by other users", async () => {
    chownSync(dataDir, statSync(dataDir).uid, process.getegid!());
    chmodSync(dataDir, 0o2777);

    await expect(removeStaleCopies()).rejects.toThrow("protected from other users' writes");
    expect(existsSync(staging)).toBe(false);
  });

  it("should refuse a non-sticky data mount writable by another group", async () => {
    chmodSync(dataDir, 0o770);
    const getegid = vi.spyOn(process, "getegid").mockReturnValue(statSync(dataDir).gid + 1);
    try {
      await expect(removeStaleCopies()).rejects.toThrow("protected from other users' writes");
      expect(existsSync(staging)).toBe(false);
    } finally {
      getegid.mockRestore();
    }
  });

  it("should refuse a non-sticky temp directory writable by the app group", async () => {
    chownSync(dataDir, statSync(dataDir).uid, process.getegid!());
    chmodSync(dataDir, 0o2770);
    const systemTemp = process.env.TMPDIR;
    vi.stubEnv("DATA_PATH", undefined);
    vi.stubEnv("TMPDIR", dataDir);

    try {
      await expect(removeStaleCopies()).rejects.toThrow("protected from other users' writes");
      expect(readdirSync(dataDir)).toEqual([]);
    } finally {
      vi.stubEnv("TMPDIR", systemTemp);
    }
  });

  it("should stream a sound copy without sessions and leave the live ones", async () => {
    const response = await post();
    expect(response.status).toBe(200);
    expect(statSync(staging).mode & 0o777).toBe(0o700);
    expect(leftovers()).toEqual([]);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const length = Number(response.headers.get("x-download-length"));
    expect(response.headers.get("content-disposition")).toMatch(/board-games-backup-\d{4}-\d{2}-\d{2}\.db"$/);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes).toHaveLength(length);
    // Gone from the pages too, not only from the table
    expect(bytes.includes(hash("admin-token"))).toBe(false);
    expect(bytes.includes(hash("member-token"))).toBe(false);
    expect(bytes.includes("chat-title-secret")).toBe(false);
    expect(bytes.includes("chat-text-secret")).toBe(false);

    const copy = path.join(dir, "downloaded.db");
    writeFileSync(copy, bytes);
    const db = new DatabaseSync(copy);
    const count = (table: string) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n;
    expect(db.prepare("PRAGMA integrity_check").get()).toEqual({ integrity_check: "ok" });
    expect(count("Session")).toBe(0);
    expect(count("Chat") as number + Number(count("ChatMessage"))).toBe(0);
    expect(count("User")).toBe(2);
    expect(count("GamePlay")).toBe(PLAYS);
    db.close();

    expect(await prisma.session.count()).toBe(2);
  });

  it("should run one at a time and free the slot when the client gives up", async () => {
    const first = await post();

    expect((await post()).status).toBe(409);
    const form = await post({ "sec-fetch-site": "same-origin", accept: "text/html" });
    expect(form.status).toBe(303);
    expect(form.headers.get("location")).toBe("/settings?section=data&backup=busy");

    await first.body!.cancel();
    const second = await post();
    expect(second.status).toBe(200);
    await second.body!.cancel();
    expect(leftovers()).toEqual([]);
  });

  it("should free the slot when the request is aborted before reading", async () => {
    const client = new AbortController();
    await post(undefined, client.signal);
    client.abort();

    const next = await post();
    expect(next.status).toBe(200);
    await next.body!.cancel();
  });

  it("should free the slot and leave no file when the copy fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const vacuum = vi.spyOn(prisma, "$executeRaw").mockRejectedValueOnce(new Error("disk full"));

    expect((await post()).status).toBe(500);
    expect(leftovers()).toEqual([]);

    vacuum.mockRestore();
    const next = await post();
    expect(next.status).toBe(200);
    await next.body!.cancel();
  });

  it("should remove the copy when it fails after the file exists", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let written = false;
    const vacuum = vi.spyOn(prisma, "$executeRaw").mockImplementationOnce(((
      _sql: TemplateStringsArray,
      target: string
    ) => {
      writeFileSync(target, "not a database, so emptying its sessions fails");
      written = true;
      return Promise.resolve(0);
    }) as never);

    expect((await post()).status).toBe(500);
    expect(written).toBe(true);
    expect(leftovers()).toEqual([]);
    vacuum.mockRestore();
    const next = await post();
    expect(next.status).toBe(200);
    await next.body!.cancel();
  });

  it("should give up on a download that reads nothing", async () => {
    const wait = globalThis.setTimeout;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const stalled = await post();
      // The stream reads ahead one chunk; that read is real and restarts the clock
      await new Promise((resolve) => wait(resolve, 50));
      await vi.advanceTimersByTimeAsync(STALL_MS - 1);
      expect((await post()).status).toBe(409);

      await vi.advanceTimersByTimeAsync(1);

      const next = await post();
      expect(next.status).toBe(200);
      await next.body!.cancel();
      // The stalled one fails rather than ending as if whole
      await expect(stalled.arrayBuffer()).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });

  it("should keep a concurrent instance's copy until its staging lock is released", async () => {
    mkdirSync(staging, { mode: 0o700 });
    const lock = new DatabaseSync(path.join(staging, "staging-lock.db"));
    const active = stagedCopy("abc123");
    writeFileSync(path.join(active, "copy.db"), "copy in progress");
    writeFileSync(path.join(active, "copy.db-journal"), "journal in progress");
    lock.exec("BEGIN IMMEDIATE");
    try {
      await removeStaleCopies();
      expect((await post()).status).toBe(409);
      expect(readFileSync(path.join(active, "copy.db"), "utf8")).toBe("copy in progress");
    } finally {
      lock.close();
    }

    // A killed process also releases the lock, leaving the incomplete copy and its journal.
    await removeStaleCopies();

    expect(leftovers()).toEqual([]);
  });

  it("should use private staging when falling back to the temp directory", async () => {
    const systemTemp = process.env.TMPDIR;
    vi.stubEnv("DATA_PATH", undefined);
    vi.stubEnv("TMPDIR", dataDir);
    const unrelated = path.join(dataDir, "backup-export-personal.db");
    writeFileSync(unrelated, "keep this file");
    try {
      const response = await post();
      expect(response.status).toBe(200);
      await response.body!.cancel();

      const uid = process.geteuid?.();
      const stagingName = uid === undefined ? ".board-game-geek-backup" : `.board-game-geek-backup-${uid}`;
      expect(statSync(path.join(dataDir, stagingName)).mode & 0o777).toBe(0o700);
      expect(readFileSync(unrelated, "utf8")).toBe("keep this file");
    } finally {
      vi.stubEnv("TMPDIR", systemTemp);
    }
  });

  it("should keep links and unrelated contents in staging", async () => {
    mkdirSync(staging, { mode: 0o700 });
    const linked = stagedCopy("linked");
    const hardLinked = stagedCopy("hardln");
    const extra = stagedCopy("extra1");
    const lookalike = stagedCopy("unrelated");
    const external = path.join(dataDir, "external.db");
    writeFileSync(external, "keep this file");
    symlinkSync(external, path.join(linked, "copy.db"));
    linkSync(external, path.join(hardLinked, "copy.db"));
    symlinkSync(dataDir, path.join(staging, "backup-export-symdir"), "dir");
    writeFileSync(path.join(extra, "keep.db"), "keep this too");
    writeFileSync(path.join(extra, "copy.db"), "keep the whole directory");
    writeFileSync(path.join(lookalike, "copy.db"), "keep the differently named directory");

    const response = await post();
    expect(response.status).toBe(200);
    await response.body!.cancel();

    expect(leftovers().sort()).toEqual([
      "backup-export-extra1", "backup-export-hardln", "backup-export-linked",
      "backup-export-symdir", "backup-export-unrelated",
    ]);
    expect(readFileSync(path.join(extra, "copy.db"), "utf8")).toBe("keep the whole directory");
    expect(readFileSync(external, "utf8")).toBe("keep this file");
  });

  it("should refuse a symlink in place of the staging directory", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const external = path.join(dataDir, "external");
    const unrelated = path.join(external, "backup-export-abc123");
    mkdirSync(unrelated, { recursive: true, mode: 0o700 });
    writeFileSync(path.join(unrelated, "copy.db"), "keep this file");
    symlinkSync(external, staging, "dir");

    try {
      expect((await post()).status).toBe(500);
      expect(readFileSync(path.join(unrelated, "copy.db"), "utf8")).toBe("keep this file");
      expect(existsSync(path.join(external, "staging-lock.db"))).toBe(false);
    } finally {
      log.mockRestore();
    }
  });
});

describe("readiness", () => {
  it("should fail when the database cannot be written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await ready.GET()).status).toBe(200);

    chmodSync(file, 0o444);
    try {
      expect((await ready.GET()).status).toBe(503);
    } finally {
      chmodSync(file, 0o644);
    }
  });
});
