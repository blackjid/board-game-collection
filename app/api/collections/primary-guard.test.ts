// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { dbCollection } from "@/test/factories";

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
// The real role checks, for whoever is signed in
vi.mock("@/lib/auth", async () => {
  const { AuthError } = await import("@/lib/http-error");
  const { canManageCollection } = await import("@/lib/roles");
  const only = (allowed: (user: { role: string }) => boolean) => async () => {
    if (!allowed(await getCurrentUser())) throw new AuthError("Forbidden");
  };
  return {
    getCurrentUser,
    requireAuth: vi.fn(),
    requireAdmin: only((user) => user.role === "admin"),
    requireCollectionManager: only(canManageCollection),
  };
});

import prisma from "@/lib/prisma";
import { PATCH } from "./[id]/route";
import { DELETE as unshare, POST as share } from "./[id]/share/route";

const context = { params: Promise.resolve({ id: "c1" }) };
const request = (method: string) =>
  new NextRequest("http://localhost/api/collections/c1", { method, body: '{"name":"New"}' });

describe("a list's settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.collection.update).mockResolvedValue({
      ...dbCollection({ id: "c1" }),
      _count: { games: 0 },
    } as never);
  });

  describe.each([
    ["rename", () => PATCH(request("PATCH"), context)],
    ["share", () => share(request("POST"), context)],
    ["unshare", () => unshare(request("DELETE"), context)],
  ])("%s", (_, act) => {
    it.each([
      ["manager", false, 200],
      ["manager", true, 403],
      ["admin", true, 200],
    ])("as %s, primary: %s, answers %i", async (role, isPrimary, status) => {
      getCurrentUser.mockResolvedValue({ id: "u", role });
      vi.mocked(prisma.collection.findUnique).mockResolvedValue(dbCollection({ id: "c1", isPrimary }));

      expect((await act()).status).toBe(status);
      expect(prisma.collection.update).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
    });
  });
});
