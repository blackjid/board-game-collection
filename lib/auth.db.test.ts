// @vitest-environment node
// Real database: transactions, nested deletes and the session migration
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined,
  }),
}));

describe("authentication against a real database", () => {
  let db: TestDb;
  let auth: typeof import("./auth");

  beforeAll(async () => {
    db = await createTestDb();
    auth = await import("./auth");
  });

  beforeEach(async () => {
    cookieJar.clear();
    await db.prisma.user.deleteMany();
  });

  afterAll(() => db.cleanup());

  const request = (url: string, method: string, body: object) =>
    new NextRequest(`http://localhost${url}`, { method, body: JSON.stringify(body) });

  it("should create one admin when first registrations race", async () => {
    const { POST } = await import("@/app/api/auth/register/route");

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        POST(
          request("/api/auth/register", "POST", {
            email: `${i}@x.com`,
            password: "password123",
          })
        )
      )
    );

    expect(responses.map((r) => r.status).sort()).toEqual([200, 403, 403, 403, 403]);
    expect(await db.prisma.user.count()).toBe(1);
  });

  it("should store only token hashes and purge expired rows", async () => {
    const user = await db.prisma.user.create({ data: { email: "a@x", passwordHash: "h" } });
    await db.prisma.session.create({
      data: { id: "old", userId: user.id, expiresAt: new Date(0) },
    });

    const token = (await auth.createSession(user.id, "h"))!;

    const sessions = await db.prisma.session.findMany();
    expect(sessions.map((s) => s.id)).toEqual([auth.hashSessionToken(token)]);
    cookieJar.set("session_id", token);
    expect((await auth.getCurrentUser())?.id).toBe(user.id);
    // The stored id is not a credential
    cookieJar.set("session_id", sessions[0].id);
    expect(await auth.getCurrentUser()).toBeNull();
  });

  it("should end other sessions when a password changes", async () => {
    const { PATCH } = await import("@/app/api/auth/users/[id]/route");
    const create = (email: string, role: string) =>
      db.prisma.user.create({ data: { email, role, passwordHash: "h" } });
    const admin = await create("admin@x", "admin");
    const bob = await create("bob@x", "user");
    const current = (await auth.createSession(admin.id, "h"))!;
    await auth.createSession(admin.id, "h");
    await auth.createSession(bob.id, "h");
    cookieJar.set("session_id", current);
    const setPassword = (id: string) =>
      PATCH(request(`/api/auth/users/${id}`, "PATCH", { password: "a new password" }), {
        params: Promise.resolve({ id }),
      });
    const sessionsOf = (userId: string) => db.prisma.session.findMany({ where: { userId } });

    expect((await setPassword(bob.id)).status).toBe(200);
    expect(await sessionsOf(bob.id)).toHaveLength(0);
    expect(await sessionsOf(admin.id)).toHaveLength(2);

    expect((await setPassword(admin.id)).status).toBe(200);
    expect((await sessionsOf(admin.id)).map((s) => s.id)).toEqual([
      auth.hashSessionToken(current),
    ]);
  });

  it("should verify hashes written by bcryptjs", async () => {
    // cost 4, password "old123"
    const stored = "$2b$04$jwEoRMhayzaedniJuQ2qLuozp/6t6g6N7NlYBcBuP0gHjTuNvRhvi";

    for (const hash of [stored, stored.replace("$2b$", "$2a$")]) {
      expect(await auth.verifyPassword("old123", hash)).toBe(true);
      expect(await auth.verifyPassword("old124", hash)).toBe(false);
    }
  });

  it("should not give a session to a login that raced a password reset", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const user = await db.prisma.user.create({
      data: { email: "a@x.com", passwordHash: await auth.hashPassword("old password") },
    });
    const verify = auth.verifyPassword;
    const spy = vi.spyOn(auth, "verifyPassword").mockImplementation(async (password, hash) => {
      const valid = await verify(password, hash);
      // The admin resets the password between the check and the session
      await db.prisma.user.update({ where: { id: user.id }, data: { passwordHash: "new" } });
      return valid;
    });

    const response = await POST(
      request("/api/auth/login", "POST", { email: "a@x.com", password: "old password" })
    );

    expect(spy).toHaveBeenCalled();
    expect(response.status).toBe(401);
    expect(await db.prisma.session.count()).toBe(0);
    spy.mockRestore();
  });

  it("should keep an admin when two admins demote or delete each other", async () => {
    const route = await import("@/app/api/auth/users/[id]/route");
    const create = (email: string) =>
      db.prisma.user.create({ data: { email, role: "admin", passwordHash: "h" } });

    for (const method of ["PATCH", "DELETE"] as const) {
      await db.prisma.user.deleteMany();
      const [a, b] = [await create("a@x"), await create("b@x")];
      // Each request has passed requireAdmin before the other one lands
      const spy = vi
        .spyOn(auth, "requireAdmin")
        .mockResolvedValueOnce(a)
        .mockResolvedValueOnce(b);
      const act = (id: string) =>
        route[method](
          new NextRequest(`http://localhost/api/auth/users/${id}`, {
            method,
            ...(method === "PATCH" && { body: JSON.stringify({ role: "user" }) }),
          }),
          { params: Promise.resolve({ id }) }
        );

      const responses = await Promise.all([act(b.id), act(a.id)]);

      expect(responses.map((r) => r.status).sort()).toEqual([200, 403]);
      expect(await db.prisma.user.count({ where: { role: "admin" } })).toBe(1);
      spy.mockRestore();
    }
  });
});
