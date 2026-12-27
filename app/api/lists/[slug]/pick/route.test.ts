import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn(async () => null) }));
vi.mock("@/lib/collections", () => ({
  getCollectionBySlug: vi.fn(async () => ({
    games: [{ id: "1", name: "Azul", image: null, thumbnail: "t.jpg" }],
  })),
}));

import prisma from "@/lib/prisma";
import { GET } from "./route";

describe("GET /api/lists/[slug]/pick", () => {
  it("returns the computed games of an automatic list", async () => {
    // Automatic lists have no stored rows
    vi.mocked(prisma.collection.findUnique).mockResolvedValue({
      id: "a",
      slug: "top",
      name: "Top",
      type: "automatic",
      isPublic: true,
      games: [],
    } as never);

    const response = await GET(new NextRequest("http://localhost/api/lists/top/pick"), {
      params: Promise.resolve({ slug: "top" }),
    });
    const data = await response.json();

    expect(data.games).toEqual([
      expect.objectContaining({ id: "1", name: "Azul", image: "t.jpg" }),
    ]);
  });
});
