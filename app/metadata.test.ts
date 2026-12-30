import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Metadata } from "next";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/stats", () => ({ getPlayerStats: vi.fn(), getStats: vi.fn(), getGameStats: vi.fn() }));
// The pages' own components are not under test
vi.mock("@/components/picker/Picker", () => ({ Picker: () => null }));

import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getPlayerStats } from "@/lib/stats";
import { dbCollection, dbGame } from "@/test/factories";
import { generateMetadata as gameMetadata } from "./(main)/game/[id]/page";
import { generateMetadata as listMetadata } from "./(main)/lists/[slug]/page";
import { generateMetadata as pickMetadata } from "./(main)/pick/lists/[slug]/page";
import { generateMetadata as playerMetadata } from "./(main)/players/[id]/page";

const TOKEN = "secret-share-token";
const secretList = dbCollection({
  id: "c1",
  name: "Secret List",
  slug: "secret",
  isPublic: false,
  isPrimary: false,
  shareToken: TOKEN,
});
const user = { id: "u", role: "user" } as never;

const forGame = (token?: string) =>
  gameMetadata({ params: Promise.resolve({ id: "42" }), searchParams: Promise.resolve({ token }) });
const forList = (make: typeof listMetadata, token?: string) =>
  make({ params: Promise.resolve({ slug: "secret" }), searchParams: Promise.resolve({ token }) });

/** Nothing private, and never the token in a URL */
const expectHidden = (metadata: Metadata) => {
  expect(JSON.stringify(metadata)).not.toMatch(/Secret|example\.com\/cover|secret-share-token/);
  expect(metadata.openGraph).toBeUndefined();
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BASE_URL", "https://games.example.test");
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  vi.mocked(prisma.collection.findMany).mockResolvedValue([secretList]);
  vi.mocked(prisma.collection.findUnique).mockResolvedValue({
    ...secretList,
    games: [],
    _count: { games: 0 },
  } as never);
  vi.mocked(prisma.collection.findFirst).mockResolvedValue(null);
  // The game is only in the private list
  vi.mocked(prisma.collectionGame.findMany).mockImplementation((async (args: {
    where: { collectionId: { in?: string[] } };
  }) =>
    args.where.collectionId?.in?.includes("c1") ? [{ gameId: "42", removedAt: null }] : []) as never);
  vi.mocked(prisma.game.findUnique).mockResolvedValue({
    ...dbGame({ id: "42", name: "Secret Game", image: "https://example.com/cover.jpg" }),
    collections: [],
    relationshipsFrom: [],
    relationshipsTo: [],
  } as never);
});

afterEach(() => vi.unstubAllEnvs());

describe("game metadata", () => {
  it("tells an anonymous viewer nothing about a hidden game", async () => {
    const metadata = await forGame();
    expect(metadata).toEqual({ title: "Game not found" });
    expectHidden(await forGame("wrong-token"));
  });

  it("describes it for a signed-in user, with a canonical URL", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    const metadata = await forGame();
    expect(metadata.title).toBe("Secret Game");
    expect(metadata.alternates?.canonical).toBe("https://games.example.test/game/42");
    expect(metadata.openGraph?.images).toEqual(["https://example.com/cover.jpg"]);
  });

  it("describes it for a share token holder without putting the token in a URL", async () => {
    const metadata = await forGame(TOKEN);
    expect(metadata.title).toBe("Secret Game");
    expect(metadata.alternates).toBeUndefined();
    expect(JSON.stringify(metadata)).not.toContain(TOKEN);
    expect(metadata.openGraph).not.toHaveProperty("url", expect.any(String));
  });
});

describe.each([
  ["list", listMetadata, "Secret List"],
  ["list picker", pickMetadata, "Pick a game: Secret List"],
])("%s metadata", (_name, make, title) => {
  it("hides a private list from anonymous viewers", async () => {
    expectHidden(await forList(make));
    expectHidden(await forList(make, "wrong-token"));
  });

  it("names it for a signed-in user and for the share token, never with the token", async () => {
    const byToken = await forList(make, TOKEN);
    expect(byToken.title).toBe(title);
    expect(byToken.alternates).toBeUndefined();
    expect(JSON.stringify(byToken)).not.toContain(TOKEN);

    vi.mocked(getCurrentUser).mockResolvedValue(user);
    const signedIn = await forList(make);
    expect(signedIn.title).toBe(title);
    expect(signedIn.alternates?.canonical).toMatch(/^https:\/\/games\.example\.test\/.*secret$/);
  });
});

describe("player metadata", () => {
  const forPlayer = () => playerMetadata({ params: Promise.resolve({ id: "p1" }) });

  it("names a player only for signed-in users", async () => {
    vi.mocked(getPlayerStats).mockResolvedValue({ name: "Secret Player" } as never);
    expect(await forPlayer()).toEqual({ title: "Player" });
    expect(getPlayerStats).not.toHaveBeenCalled();

    vi.mocked(getCurrentUser).mockResolvedValue(user);
    expect((await forPlayer()).title).toBe("Secret Player");
  });
});
