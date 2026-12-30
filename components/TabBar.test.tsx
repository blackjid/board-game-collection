import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TabBar } from "./TabBar";
import { ViewerContext } from "@/lib/signed-in";

const at = vi.hoisted(() => ({ path: "/", query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.query),
}));

const ann = { name: "Ann", email: "a@b.c" };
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
      ["Account", "/account", null],
    ]);
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });

  it("counts a list as part of the games", () => {
    expect(tabs("/lists/party", true)[0]).toEqual(["Games", "/", "true"]);
  });

  it("has the games and the account for a visitor", () => {
    expect(tabs("/", false)).toEqual([
      ["Games", "/", "page"],
      ["Account", "/account", null],
    ]);
  });

  it("is not there for who came by a share link", () => {
    expect(tabs("/lists/party?token=abc", false)).toEqual([]);
    expect(tabs("/lists/party?token=abc", true)).toHaveLength(4);
  });

  it.each(["/profile", "/settings"])("counts %s as part of the account", (path) => {
    expect(tabs(path, true)[3]).toEqual(["Account", "/account", "true"]);
    // The letter in the avatar is not part of the name
    expect(screen.getByRole("link", { name: "Account" })).toBeInTheDocument();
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
