import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactElement } from "react";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/games", () => ({
  getGameById: vi.fn(),
  getManualLists: vi.fn(),
}));
vi.mock("@/lib/visibility", () => ({ getVisibility: vi.fn() }));
vi.mock("@/lib/plays", () => ({ listGamePlays: vi.fn() }));
vi.mock("./GameDetailClient", () => ({ GameDetailClient: () => null }));

import { getCurrentUser } from "@/lib/auth";
import { getGameById, getManualLists } from "@/lib/games";
import { listGamePlays } from "@/lib/plays";
import GameDetailPage from "./page";

const plays = [{ id: "p1" }];
const lists = [{ id: "l1", name: "Secret", gameIds: ["g1"] }];

async function renderAs(role: string | null) {
  vi.mocked(getCurrentUser).mockResolvedValue(
    role ? ({ id: "u", role } as never) : null
  );
  const element = (await GameDetailPage({
    params: Promise.resolve({ id: "g1" }),
    searchParams: Promise.resolve({}),
  })) as ReactElement<{
    children: ReactElement<{ plays: unknown[]; lists: unknown[] }>;
  }>;
  return element.props.children.props;
}

describe("GameDetailPage server props", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getGameById).mockResolvedValue({ id: "g1" } as never);
    vi.mocked(getManualLists).mockResolvedValue(lists);
    vi.mocked(listGamePlays).mockResolvedValue(plays as never);
  });

  it("sends no plays or lists to anonymous visitors", async () => {
    const props = await renderAs(null);

    expect(props.plays).toEqual([]);
    expect(props.lists).toEqual([]);
    expect(listGamePlays).not.toHaveBeenCalled();
  });

  it("sends plays but no lists to a non-admin user", async () => {
    const props = await renderAs("user");

    expect(props.plays).toEqual(plays);
    expect(props.lists).toEqual([]);
  });

  it("sends plays and lists to an admin", async () => {
    const props = await renderAs("admin");

    expect(props.plays).toEqual(plays);
    expect(props.lists).toEqual(lists);
  });
});
