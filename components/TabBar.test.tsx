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

  it("is not there for who came by a share link", () => {
    expect(tabs("/lists/party?token=abc", false)).toEqual([]);
    expect(tabs("/lists/party?token=abc", true)).toHaveLength(3);
  });

  it.each([["/profile", "true"], ["/settings", "true"], ["/plays", null]])("on %s, More is the current place: %s", (path, current) => {
    tabs(path, true);
    expect(screen.getByRole("button", { name: "More" }).getAttribute("aria-current")).toBe(current);
  });

  it("has a search on every page that has none of its own", () => {
    const has = (path: string) => {
      tabs(path, true);
      const found = screen.queryByRole("button", { name: "Open search" }) !== null;
      cleanup();
      return found;
    };
    expect(["/plays", "/stats", "/profile", "/settings"].map(has)).toEqual([true, true, true, true]);
    expect(["/", "/lists/party", "/game/13"].map(has)).toEqual([false, false, false]);
  });

  it.each(["/game/13", "/pick", "/pick/lists/party", "/pick/session/ABC123"])("is not on %s", (path) => {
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
