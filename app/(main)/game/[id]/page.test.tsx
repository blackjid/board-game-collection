import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactElement } from "react";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/games", () => ({ getGameById: vi.fn() }));
vi.mock("@/lib/collections", () => ({ getManualLists: vi.fn(), getListsOfGame: vi.fn() }));
vi.mock("@/lib/visibility", () => ({ getVisibility: vi.fn() }));
vi.mock("@/lib/plays", () => ({ getGamePlaysPage: vi.fn() }));
vi.mock("@/lib/stats", () => ({ getGameStats: vi.fn() }));
vi.mock("@/lib/loans", () => ({ getLoansOfGame: vi.fn() }));
vi.mock("./GameDetailClient", () => ({ GameDetailClient: () => null }));

import { getCurrentUser } from "@/lib/auth";
import { getGameById } from "@/lib/games";
import { getListsOfGame, getManualLists } from "@/lib/collections";
import { getGamePlaysPage } from "@/lib/plays";
import { getGameStats } from "@/lib/stats";
import { getLoansOfGame } from "@/lib/loans";
import { gameData } from "@/test/factories";
import GameDetailPage from "./page";

const plays = { items: [{ id: "p1" }], nextCursor: null, total: 1 };
const lists = [{ id: "l1", name: "Secret", isLocked: false, isWishlist: false, gameIds: ["g1"] }];

async function renderAs(role: string | null) {
  vi.mocked(getCurrentUser).mockResolvedValue(
    role ? ({ id: "u", role } as never) : null
  );
  const element = (await GameDetailPage({
    params: Promise.resolve({ id: "g1" }),
    searchParams: Promise.resolve({}),
  })) as ReactElement<{
    children: ReactElement<{ plays: unknown; lists: unknown[]; stats: unknown; ownership: unknown; lentTo?: string }>;
  }>;
  return element.props.children.props;
}

describe("GameDetailPage server props", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getGameById).mockResolvedValue(gameData({ id: "g1" }));
    vi.mocked(getManualLists).mockResolvedValue(lists);
    vi.mocked(getListsOfGame).mockResolvedValue([]);
    vi.mocked(getLoansOfGame).mockResolvedValue([
      { playerId: "p", to: "Robin", lentAt: "2026-12-01", returnedAt: null, note: null },
    ] as never);
    vi.mocked(getGamePlaysPage).mockResolvedValue(plays as never);
  });

  it("sends no plays or lists to anonymous visitors", async () => {
    const props = await renderAs(null);

    expect(props.plays).toEqual({ items: [], nextCursor: null, total: 0 });
    expect(props.lists).toEqual([]);
    expect(getGamePlaysPage).not.toHaveBeenCalled();
    expect(props.stats).toBeNull();
    expect(getGameStats).not.toHaveBeenCalled();
    expect(props.ownership).toBeNull();
    expect(getListsOfGame).not.toHaveBeenCalled();
    expect(props.lentTo).toBeUndefined();
  });

  it("sends plays but no lists to a non-admin user", async () => {
    const props = await renderAs("user");

    expect(props.lentTo).toBe("Robin");
    expect(props.plays).toEqual(plays);
    expect(props.lists).toEqual([]);
  });

  it("sends plays and lists to an admin", async () => {
    const props = await renderAs("admin");

    expect(props.plays).toEqual(plays);
    expect(props.lists).toEqual(lists);
  });
});
