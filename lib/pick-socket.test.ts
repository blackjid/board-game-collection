// @vitest-environment node
// Real Socket.IO server and clients on a throwaway SQLite database
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { io as connect, type Socket } from "socket.io-client";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { SessionInfo } from "./socket-events";
import type { PickServer } from "./pick-socket";

vi.unmock("@/lib/prisma");
vi.mock("./pick-sessions", async (original) => {
  const actual = await original<typeof import("./pick-sessions")>();
  return { ...actual, findMember: vi.fn(actual.findMember) };
});

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");
const GRACE_MS = 800;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("pick sockets", () => {
  let dir: string;
  let url: string;
  let prisma: typeof import("./prisma").default;
  let pick: typeof import("./pick-sessions");
  let io: PickServer;
  let stop: () => void;
  const clients: Socket[] = [];

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "pick-socket-"));
    const dbUrl = `file:${path.join(dir, "test.db")}`;
    const db = await new PrismaLibSql({ url: dbUrl }).connect();
    for (const name of readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort()) {
      await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
    await db.dispose();

    vi.stubEnv("DATABASE_URL", dbUrl);
    vi.spyOn(console, "log").mockImplementation(() => {});
    prisma = (await import("./prisma")).default;
    pick = await import("./pick-sessions");
    const { attachPickSockets } = await import("./pick-socket");

    const http = createServer();
    io = new Server(http);
    stop = attachPickSockets(io, GRACE_MS);
    await new Promise<void>((r) => http.listen(0, r));
    url = `http://localhost:${(http.address() as AddressInfo).port}`;
  });

  afterEach(() => {
    clients.splice(0).forEach((c) => c.disconnect());
  });

  afterAll(async () => {
    stop();
    await io.close();
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  interface Player {
    id: string;
    secret: string;
  }

  async function session(code: string) {
    const host = await pick.createSessionWithHost(
      { code, hostName: "Ann", filtersJson: "{}", gameIdsJson: "[]" },
      { status: "picking", progress: 0 }
    );
    const bob = await pick.joinSession(code, "Bob", []);
    return {
      ann: { id: host.playerId, secret: host.secret },
      bob: { id: bob.player.id, secret: bob.secret },
    };
  }

  function client(code: string, player: Player, secret = player.secret) {
    const socket = connect(url, {
      path: "/socket.io",
      extraHeaders: { cookie: `pick_${code}=${secret}` },
      transports: ["websocket"],
      forceNew: true,
    });
    const seen: { last?: SessionInfo; errors: { message: string; retry?: boolean }[] } = {
      errors: [],
    };
    socket.on("connect", () => socket.emit("join-session", { sessionCode: code, playerId: player.id }));
    socket.on("session-update", (s: SessionInfo) => (seen.last = s));
    socket.on("error", (e) => seen.errors.push(e));
    clients.push(socket);
    return { socket, seen };
  }

  const host = async (code: string) =>
    (await pick.getSnapshot(code)).players.find((p) => p.isHost)?.name;

  it("rejects a player id without its secret", async () => {
    const { ann } = await session("AUTH01");
    const { seen } = client("AUTH01", ann, "wrong");

    await vi.waitFor(() => expect(seen.errors).toHaveLength(1));
    expect(seen.errors[0].retry).toBeUndefined();
    expect(seen.last).toBeUndefined();
    expect(io.sockets.adapter.rooms.get("AUTH01")).toBeUndefined();
  });

  it("sends updates to that session's players only", async () => {
    const one = await session("ROOM01");
    const two = await session("ROOM02");
    const ann = client("ROOM01", one.ann);
    const other = client("ROOM02", two.ann);
    await vi.waitFor(() => expect(ann.seen.last).toBeDefined());
    await vi.waitFor(() => expect(other.seen.last).toBeDefined());
    const updates: string[] = [];
    ann.socket.on("session-update", () => updates.push("ROOM01"));
    other.socket.on("session-update", () => updates.push("ROOM02"));

    await pick.broadcastSession("ROOM01");
    await vi.waitFor(() => expect(updates).toContain("ROOM01"));
    // Anything sent to ROOM02 would have arrived before this round trip ends
    await pick.broadcastSession("ROOM02");
    await vi.waitFor(() => expect(updates).toContain("ROOM02"));
    expect(updates).toEqual(["ROOM01", "ROOM02"]);
  });

  it("flags a transient join failure so the client retries", async () => {
    const { ann } = await session("RETRY1");
    vi.mocked(pick.findMember).mockRejectedValueOnce(new Error("busy"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const { socket, seen } = client("RETRY1", ann);

    await vi.waitFor(() => expect(seen.errors[0]?.retry).toBe(true));
    socket.emit("join-session", { sessionCode: "RETRY1", playerId: ann.id });
    await vi.waitFor(() => expect(seen.last?.players).toHaveLength(2));
  });

  it("gives a refreshing host a full grace period, then hands over", async () => {
    const { ann, bob } = await session("HOST01");
    const first = client("HOST01", ann);
    await vi.waitFor(() => expect(first.seen.last).toBeDefined());
    const guest = client("HOST01", bob); // starts a handover timer
    await vi.waitFor(() => expect(guest.seen.last).toBeDefined());

    // Leave shortly before that timer fires: it must not count
    await sleep(GRACE_MS * 0.6);
    first.socket.disconnect();
    await sleep(GRACE_MS * 0.7); // past the old timer, within the new one
    expect(await host("HOST01")).toBe("Ann");

    // Reconnect and stay past the grace period
    const again = client("HOST01", ann);
    await vi.waitFor(() => expect(again.seen.last).toBeDefined());
    await sleep(GRACE_MS * 1.5);
    expect(await host("HOST01")).toBe("Ann");

    again.socket.disconnect();
    await vi.waitFor(
      () => expect(guest.seen.last?.players.find((p) => p.isHost)?.name).toBe("Bob"),
      { timeout: GRACE_MS * 4 }
    );
  });
});
