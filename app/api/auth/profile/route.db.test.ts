// @vitest-environment node
// Real database: nested session deletes and the conditional password update
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { ACCOUNT_FREE_FAILURES, resetLoginLimiter } from "@/lib/rate-limit";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined,
  }),
}));

const OLD = "the old password";
const NEW = "the new password";

describe("own profile against a real database", () => {
  let db: TestDb;
  let auth: typeof import("@/lib/auth");
  let profile: typeof import("./route");
  let password: typeof import("./password/route");
  let sessions: typeof import("./sessions/route");
  let oldHash: string;

  beforeAll(async () => {
    db = await createTestDb();
    auth = await import("@/lib/auth");
    profile = await import("./route");
    password = await import("./password/route");
    sessions = await import("./sessions/route");
    oldHash = await auth.hashPassword(OLD);
  });

  beforeEach(async () => {
    cookieJar.clear();
    resetLoginLimiter();
    await db.prisma.user.deleteMany();
  });

  afterAll(() => db.cleanup());

  const request = (method: string, body: object) =>
    new NextRequest("http://localhost/api/auth/profile", { method, body: JSON.stringify(body) });
  const change = (currentPassword: string, newPassword: string) =>
    password.POST(request("POST", { currentPassword, newPassword }));
  const sessionIds = async (userId: string) =>
    (await db.prisma.session.findMany({ where: { userId } })).map((s) => s.id).sort();
  const stored = async (id: string) => db.prisma.user.findUniqueOrThrow({ where: { id } });

  /** A user with two sessions, signed in on the first */
  async function signIn(email = "ann@x.com") {
    const user = await db.prisma.user.create({ data: { email, passwordHash: oldHash } });
    const token = (await auth.createSession(user.id, oldHash))!;
    await auth.createSession(user.id, oldHash);
    cookieJar.set("session_id", token);
    return { ...user, current: auth.hashSessionToken(token) };
  }

  it("should change the password, keeping only this session", async () => {
    const bob = await signIn("bob@x.com");
    const ann = await signIn();

    const response = await change(OLD, NEW);

    expect(response.status).toBe(200);
    expect(response.cookies.get("login_device")?.value).toBeTruthy();
    expect(await auth.verifyPassword(NEW, (await stored(ann.id)).passwordHash)).toBe(true);
    expect(await sessionIds(ann.id)).toEqual([ann.current]);
    expect((await auth.getCurrentUser())?.id).toBe(ann.id);
    expect((await stored(bob.id)).passwordHash).toBe(oldHash);
    expect(await sessionIds(bob.id)).toHaveLength(2);
  });

  it.each([
    ["a wrong current password", "not my password", NEW, "Current password is incorrect"],
    ["a weak new password", OLD, "short", "Password must be at least 10 characters"],
    ["no current password", "", NEW, "Current password is required"],
  ])("should change nothing with %s", async (_, current, next, error) => {
    const ann = await signIn();

    const response = await change(current, next);

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(error);
    expect((await stored(ann.id)).passwordHash).toBe(oldHash);
    expect(await sessionIds(ann.id)).toHaveLength(2);
    expect((await auth.getCurrentUser())?.id).toBe(ann.id);
  });

  it("should stop checking passwords after too many wrong ones", async () => {
    const ann = await signIn();
    for (let i = 0; i < ACCOUNT_FREE_FAILURES; i++) {
      expect((await change("not my password", NEW)).status).toBe(400);
    }

    const response = await change(OLD, NEW);

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBeTruthy();
    expect((await stored(ann.id)).passwordHash).toBe(oldHash);
  });

  it("should save only the name, trimmed, and clear a blank one", async () => {
    const ann = await signIn();
    const save = (body: object) => profile.PATCH(request("PATCH", body));

    expect((await save({ name: "  Ann  ", role: "admin", email: "z@x.com" })).status).toBe(200);
    expect(await stored(ann.id)).toMatchObject({ name: "Ann", role: "user", email: "ann@x.com" });
    expect((await save({ name: "   " })).status).toBe(200);
    expect((await stored(ann.id)).name).toBeNull();
  });

  it.each([{}, { name: 5 }, { name: "a".repeat(101) }])("should reject %j as a name", async (body) => {
    const ann = await signIn();

    expect((await profile.PATCH(request("PATCH", body))).status).toBe(400);
    expect((await stored(ann.id)).name).toBeNull();
  });

  it("should sign out only the caller's other sessions", async () => {
    const bob = await signIn("bob@x.com");
    const ann = await signIn();

    const response = await sessions.DELETE();

    expect(await response.json()).toEqual({ count: 1 });
    expect(await sessionIds(ann.id)).toEqual([ann.current]);
    expect(await sessionIds(bob.id)).toHaveLength(2);
  });

  it("should turn anonymous callers away", async () => {
    const ann = await signIn();
    cookieJar.clear();

    const responses = await Promise.all([
      profile.PATCH(request("PATCH", { name: "Eve" })),
      change(OLD, NEW),
      sessions.DELETE(),
    ]);

    expect(responses.map((r) => r.status)).toEqual([401, 401, 401]);
    expect(await stored(ann.id)).toMatchObject({ name: null, passwordHash: oldHash });
    expect(await sessionIds(ann.id)).toHaveLength(2);
  });
});
