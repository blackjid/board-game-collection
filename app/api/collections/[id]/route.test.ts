import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  requireCollectionManager: vi.fn(),
}));

import prisma from "@/lib/prisma";
import { DELETE } from "./route";

const params = { params: Promise.resolve({ id: "c1" }) };
const request = () =>
  new NextRequest("http://localhost/api/collections/c1", { method: "DELETE" });

describe("DELETE /api/collections/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuses to delete the primary collection", async () => {
    vi.mocked(prisma.collection.findUnique).mockResolvedValue({
      id: "c1",
      isPrimary: true,
    } as never);

    const response = await DELETE(request(), params);

    expect(response.status).toBe(400);
    expect(prisma.collection.delete).not.toHaveBeenCalled();
  });

  it("deletes a non-primary collection", async () => {
    vi.mocked(prisma.collection.findUnique).mockResolvedValue({
      id: "c1",
      isPrimary: false,
    } as never);

    const response = await DELETE(request(), params);

    expect(response.status).toBe(200);
    expect(prisma.collection.delete).toHaveBeenCalledWith({ where: { id: "c1" } });
  });
});
