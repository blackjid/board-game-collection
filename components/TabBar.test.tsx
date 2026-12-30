import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TabBar } from "./TabBar";
import { ViewerContext } from "@/lib/signed-in";

const at = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
}));

const tabs = (path: string, signedIn: boolean) => {
  at.path = path;
  render(<TabBar signedIn={signedIn} />);
  return screen
    .queryAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")]);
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

  it("is not there for a visitor, who has one section", () => {
    expect(tabs("/", false)).toEqual([]);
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
          <TabBar signedIn />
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
