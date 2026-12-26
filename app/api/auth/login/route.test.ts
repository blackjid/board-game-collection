import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import prisma from "@/lib/prisma";

// Mock Prisma
vi.mock("@/lib/prisma", () => ({
  default: {
    user: {
      findUnique: vi.fn(),
    },
    session: {
      create: vi.fn(),
    },
  },
}));

// Mock auth functions
vi.mock("@/lib/auth", () => ({
  verifyPassword: vi.fn(),
  burnPasswordCheck: vi.fn(),
  createSession: vi.fn(),
  getSessionCookieOptions: vi.fn().mockResolvedValue({
    httpOnly: true,
    secure: false,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  }),
}));

import { verifyPassword, burnPasswordCheck, createSession, getSessionCookieOptions } from "@/lib/auth";
import { ACCOUNT_FREE_FAILURES, resetLoginLimiter } from "@/lib/rate-limit";
import { MAX_RUNNING } from "@/lib/password-gate";

describe("Login API Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLoginLimiter();
  });

  // ============================================================================
  // POST /api/auth/login
  // ============================================================================

  describe("POST /api/auth/login", () => {
    it("should return 400 when email is missing", async () => {
      const request = new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password: "password123" }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toBe("Email and password are required");
    });

    it("should return 400 when password is missing", async () => {
      const request = new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "test@example.com" }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toBe("Email and password are required");
    });

    it("should return 401 when user is not found", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      const request = new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "test@example.com", password: "password123" }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error).toBe("Invalid email or password");
    });

    it("should return 401 when password is invalid", async () => {
      const mockUser = {
        id: "user-1",
        email: "test@example.com",
        passwordHash: "hashedpassword",
        name: "Test User",
        role: "user",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser);
      vi.mocked(verifyPassword).mockResolvedValue(false);

      const request = new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "test@example.com", password: "wrongpassword" }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error).toBe("Invalid email or password");
    });

    it("should return user data on successful login", async () => {
      const mockUser = {
        id: "user-1",
        email: "test@example.com",
        passwordHash: "hashedpassword",
        name: "Test User",
        role: "admin",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser);
      vi.mocked(verifyPassword).mockResolvedValue(true);
      vi.mocked(createSession).mockResolvedValue("session-id-123");

      const request = new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "test@example.com", password: "password123" }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.user).toEqual({
        id: "user-1",
        email: "test@example.com",
        name: "Test User",
        role: "admin",
      });
      expect(createSession).toHaveBeenCalledWith("user-1", "hashedpassword");
      expect(getSessionCookieOptions).toHaveBeenCalled();
      // Verify session cookie was set
      expect(response.cookies.get("session_id")?.value).toBe("session-id-123");
    });

    it("should normalize email to lowercase", async () => {
      const mockUser = {
        id: "user-1",
        email: "test@example.com",
        passwordHash: "hashedpassword",
        name: "Test User",
        role: "user",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser);
      vi.mocked(verifyPassword).mockResolvedValue(true);
      vi.mocked(createSession).mockResolvedValue("session-id-123");

      const request = new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "TEST@EXAMPLE.COM", password: "password123" }),
      });

      await POST(request);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: "test@example.com" },
      });
    });

    const login = (password: string, cookie = "") =>
      POST(
        new NextRequest("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { cookie },
          body: JSON.stringify({ email: " Test@Example.com ", password }),
        })
      );

    it("should run a dummy password check for unknown emails", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      await login("password123");

      expect(burnPasswordCheck).toHaveBeenCalledWith("password123");
    });

    it("should answer 429 with Retry-After once guessing, but let a known device in", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        email: "test@example.com",
        passwordHash: "hashedpassword",
        name: null,
        role: "user",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(createSession).mockResolvedValue("session-id");
      vi.mocked(verifyPassword).mockImplementation(async (p) => p === "right");
      const device = (await login("right")).cookies.get("login_device")!.value;

      for (let i = 0; i < ACCOUNT_FREE_FAILURES; i++) {
        expect((await login("wrong")).status).toBe(401);
      }
      const limited = await login("right");

      expect(limited.status).toBe(429);
      expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
      expect((await limited.json()).error).toContain("Too many login attempts");
      expect((await login("right", `login_device=${device}`)).status).toBe(200);
      expect((await login("right", "login_device=forged.token")).status).toBe(429);
    });

    const user = {
      id: "user-1",
      email: "test@example.com",
      passwordHash: "hashedpassword",
      name: null,
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it("should cap checks in flight, keeping room for a known device", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(user);
      vi.mocked(createSession).mockResolvedValue("session-id");
      vi.mocked(verifyPassword).mockResolvedValue(true);
      const device = (await login("right")).cookies.get("login_device")!.value;

      let running = 0;
      let peak = 0;
      const finish: (() => void)[] = [];
      vi.mocked(verifyPassword).mockImplementation(async (password) => {
        peak = Math.max(peak, ++running);
        await new Promise<void>((resolve) => finish.push(resolve));
        running--;
        return password === "right";
      });
      const flood = Array.from({ length: 30 }, (_, i) =>
        POST(
          new NextRequest("http://localhost:3000/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ email: `${i}@example.com`, password: "x" }),
          })
        )
      );
      // Guessing at one account too
      flood.push(...Array.from({ length: 20 }, () => login("wrong")));
      const owner = login("right", `login_device=${device}`);

      let done = false;
      const all = Promise.all([...flood, owner]).finally(() => (done = true));
      while (!done) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        finish.splice(0).forEach((resolve) => resolve());
      }
      const responses = await all;

      expect(peak).toBeLessThanOrEqual(MAX_RUNNING);
      const busy = responses.filter((r) => r.status === 503);
      expect(busy.length).toBeGreaterThan(0);
      expect(busy[0].headers.get("Retry-After")).toBe("2");
      // The last to arrive, and still served
      expect((await owner).status).toBe(200);
    });

    it("should not let parallel guesses slip past the limit", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(user);
      vi.mocked(verifyPassword).mockResolvedValue(false);

      const statuses = (
        await Promise.all(Array.from({ length: ACCOUNT_FREE_FAILURES + 1 }, () => login("wrong")))
      ).map((r) => r.status);

      expect(statuses.filter((s) => s === 401)).toHaveLength(ACCOUNT_FREE_FAILURES);
      expect(statuses.filter((s) => s === 429)).toHaveLength(1);
    });
  });
});
