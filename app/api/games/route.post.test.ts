import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import prisma from "@/lib/prisma";
import { enqueueScrape } from "@/lib/scrape-queue";
import { dbGame, scrapeJob } from "@/test/factories";

vi.mock("@/lib/api-auth", () => ({ denyUnlessUser: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/scrape-queue", () => ({ enqueueScrape: vi.fn() }));

const post = async () => {
  const request = new NextRequest("http://localhost/api/games", {
    method: "POST",
    body: JSON.stringify({ gameId: "123", name: "A" }),
  });
  return (await POST(request)).json();
};

describe("POST /api/games", () => {
  it("reports queuedForScraping only when the job was queued", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.game.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.game.create).mockResolvedValue(dbGame({ id: "123", name: "A" }));
    vi.mocked(enqueueScrape).mockRejectedValueOnce(new Error("db down")).mockResolvedValue(scrapeJob());

    expect(await post()).toMatchObject({ wasCreated: true, queuedForScraping: false });
    expect(await post()).toMatchObject({ wasCreated: true, queuedForScraping: true });
  });
});
