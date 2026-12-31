import { describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TabBar } from "./TabBar";
import { ViewerContext } from "@/lib/signed-in";

const at = vi.hoisted(() => ({ path: "/", query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(at.query),
}));

const ann = { name: "Ann", email: "a@b.c", role: "admin" };
const tabs = (path: string, signedIn: boolean) => {
  [at.path, at.query = ""] = path.split("?");
  render(<TabBar user={signedIn ? ann : null} />);
  return screen
    .queryAllByRole("link")
    .map((link) => [link.lastChild?.textContent, link.getAttribute("href"), link.getAttribute("aria-current")]);
};

describe("TabBar", () => {
  it("has every section for a member, the current one marked", () => {
    expect(tabs("/players/1", true)).toEqual([
      ["Games", "/", null],
      ["Plays", "/plays", null],
      ["Stats", "/stats", "true"],
    ]);
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });

  it("counts a list as part of the games", () => {
    expect(tabs("/lists/party", true)[0]).toEqual(["Games", "/", "true"]);
  });

  it("has the games and More for a visitor", () => {
    expect(tabs("/", false)).toEqual([
      ["Games", "/", "page"],
    ]);
  });

  it("has Ask for who may ask, but not in a chat, which has its field there", () => {
    const has = (path: string) => {
      at.path = path;
      const { unmount } = render(<TabBar user={ann} ask />);
      const link = screen.queryByRole("link", { name: "Ask" });
      const found = link && [link.getAttribute("aria-current"), screen.queryByRole("button", { name: "Open search" }) !== null];
      unmount();
      return found;
    };
    expect(has("/ask")).toEqual(["page", true]);
    expect(has("/ask/archived")).toEqual(["true", true]);
    expect(has("/ask/abc")).toBeNull();
    expect(has("/plays")).toEqual([null, true]);
  });

  it("is not there for who came by a share link", () => {
    expect(tabs("/lists/party?token=abc", false)).toEqual([]);
    expect(tabs("/lists/party?token=abc", true)).toHaveLength(3);
  });

  it("has a search on every page that has none of its own", () => {
    const has = (path: string) => {
      tabs(path, true);
      const found = screen.queryByRole("button", { name: "Open search" }) !== null;
      cleanup();
      return found;
    };
    expect(["/plays", "/stats", "/players/1"].map(has)).toEqual([true, true, true]);
    expect(["/", "/lists/party", "/game/13"].map(has)).toEqual([false, false, false]);
  });

  it.each(["/game/13", "/profile", "/settings", "/pick", "/pick/lists/party", "/pick/session/ABC123"])("is not on %s", (path) => {
    expect(tabs(path, true)).toEqual([]);
  });

  it("counts the viewer's waiting plays, and says when one needs a fix", () => {
    at.path = "/";
    const bar = (plays: object[], viewer = "u1") => {
      localStorage.setItem("waiting-plays", JSON.stringify(plays));
      const { unmount } = render(
        <ViewerContext.Provider value={viewer}>
          <TabBar user={ann} />
        </ViewerContext.Provider>
      );
      const name = screen.getByRole("link", { name: /^Plays/ }).textContent;
      unmount();
      return name;
    };
    const play = { userId: "u1" };
    expect(bar([play, play])).toBe("Plays2, 2 waiting to be sent");
    expect(bar([play, { ...play, refused: "No" }])).toBe("Plays1, 1 needs a fix");
    expect(bar([play], "u2")).toBe("Plays");
    localStorage.clear();
  });
});
