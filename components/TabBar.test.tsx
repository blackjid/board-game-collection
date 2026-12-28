import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TabBar } from "./TabBar";
import { ShareTokenProvider } from "./ShareTokenProvider";
import { ViewerContext } from "@/lib/signed-in";

const at = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams("token=junk"),
}));

/** `token` is the one the page has checked, not the URL's */
const tabs = (path: string, signedIn: boolean, token: string | null = null) => {
  at.path = path;
  render(
    <ShareTokenProvider token={token}>
      <TabBar signedIn={signedIn} />
    </ShareTokenProvider>
  );
  return screen
    .queryAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")]);
};

describe("TabBar", () => {
  it("has every section for a member, the current one marked", () => {
    expect(tabs("/players/1", true)).toEqual([
      ["Games", "/", null],
      ["Pick", "/pick", null],
      ["Plays", "/plays", null],
      ["Stats", "/stats", "true"],
    ]);
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });

  it("gives a visitor only what they may open", () => {
    expect(tabs("/", false)).toEqual([
      ["Games", "/", "page"],
      ["Pick", "/pick", null],
    ]);
  });

  it("picks from the list on screen, keeping a visitor's share token", () => {
    expect(tabs("/lists/party", false, "a+b")).toEqual([
      ["Games", "/lists/party?token=a%2Bb", "page"],
      ["Pick", "/pick/lists/party?token=a%2Bb", null],
    ]);
  });

  it("never takes a token from the address: a junk or revoked one changes no link", () => {
    expect(tabs("/lists/party", false)).toEqual([
      ["Games", "/", "true"],
      ["Pick", "/pick/lists/party", null],
    ]);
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
