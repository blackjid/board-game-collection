// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import prisma from "@/lib/prisma";
import { GET as health } from "../health/route";
import { GET } from "./route";

vi.mock("@/lib/prisma", () => ({ default: { user: { findFirst: vi.fn() } } }));

describe("health and readiness", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is healthy without touching the database", async () => {
    const response = health();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it("is ready when the database answers", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("is not ready, and says nothing more, when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.user.findFirst).mockRejectedValue(new Error("/data/games.db is locked"));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
  });

  it("shares one query between requests that arrive together", async () => {
    await Promise.all([GET(), GET(), GET()]);
    expect(prisma.user.findFirst).toHaveBeenCalledTimes(1);

    await GET();
    expect(prisma.user.findFirst).toHaveBeenCalledTimes(2);
  });
});
