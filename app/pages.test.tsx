import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/plays", () => ({ getGamePlaysPage: vi.fn(async () => ({ items: [], nextCursor: null, total: 0 })) }));
vi.mock("@/lib/games", () => ({ getActiveGames: vi.fn(async () => []) }));
vi.mock("./(main)/plays/PlaysClient", () => ({ PlaysClient: () => null }));
vi.mock("@/components/SettingsLayoutClient", () => ({ SettingsLayoutClient: () => null }));

import { getCurrentUser } from "@/lib/auth";
import { getGamePlaysPage } from "@/lib/plays";
import PlaysPage from "./(main)/plays/page";
import SettingsLayout from "./(settings)/layout";

const as = (role: string | null) =>
  vi.mocked(getCurrentUser).mockResolvedValue(role ? ({ id: "u", role } as never) : null);

describe("server page guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends anonymous visitors of /plays to login without reading plays", async () => {
    as(null);

    await expect(PlaysPage()).rejects.toThrow("REDIRECT /login");
    expect(getGamePlaysPage).not.toHaveBeenCalled();
  });

  it("shows /plays to a user", async () => {
    as("user");

    await expect(PlaysPage()).resolves.toBeTruthy();
  });

  it.each([
    [null, "REDIRECT /login?redirect=/settings"],
    ["user", "REDIRECT /?error=unauthorized"],
  ])("keeps %s out of settings", async (role, redirect) => {
    as(role);

    await expect(SettingsLayout({ children: null })).rejects.toThrow(redirect as string);
  });

  it("shows settings to an admin", async () => {
    as("admin");

    await expect(SettingsLayout({ children: null })).resolves.toBeTruthy();
  });
});
