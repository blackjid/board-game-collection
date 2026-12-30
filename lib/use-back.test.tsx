import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { markGone, useBack } from "./use-back";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

const traverseTo = vi.fn(() => ({ committed: Promise.resolve(), finished: Promise.reject(new Error("aborted")) }));

let visits = 0;
/** The browser's history, the last page being the one on screen */
function visited(...paths: string[]) {
  const entries = paths.map((path, index) => ({ key: `k${index}`, id: `${++visits}`, index, url: `http://localhost${path}` }));
  vi.stubGlobal("navigation", { currentEntry: entries.at(-1), entries: () => entries, traverseTo });
  vi.mocked(usePathname).mockReturnValue(paths.at(-1)!.split("?")[0]);
}

function Back({ to = { href: "/", label: "Games" }, within }: { to?: { href: string; label: string }; within?: RegExp }) {
  const { href, label, onClick } = useBack(to, within);
  return <a href={href} onClick={onClick}>{label}</a>;
}
const click = (init = {}) => {
  const link = screen.getByRole("link");
  const event = createEvent.click(link, init);
  fireEvent(link, event);
  return event.defaultPrevented;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useBack", () => {
  it.each([
    [["/plays?view=timeline", "/game/1"], "Plays", "/plays?view=timeline"],
    [["/", "/stats?year=2025", "/players/1"], "Statistics", "/stats?year=2025"],
    [["/?q=catan", "/game/1"], "Games", "/?q=catan"],
    [["/lists/party", "/game/1"], "Back", "/lists/party"],
    [["/plays", "/game/1", "/game/2"], "Back", "/game/1"],
    // Pages that are not a place to go back to
    [["/plays", "/login?redirect=x", "/game/1"], "Plays", "/plays"],
    [["/plays", "/game/1?token=a", "/game/1"], "Plays", "/plays"],
  ])("from %j", (paths, label, href) => {
    visited(...paths);
    render(<Back />);
    expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", href);
  });

  it("goes through the history, so the page is as it was left", () => {
    visited("/", "/plays", "/game/1");
    render(<Back />);
    expect(click()).toBe(true);
    expect(traverseTo).toHaveBeenCalledWith("k1");
  });

  it("leaves a click for a new tab to the browser", () => {
    visited("/plays", "/game/1");
    render(<Back />);
    expect(click({ metaKey: true })).toBe(false);
    expect(traverseTo).not.toHaveBeenCalled();
  });

  it("skips a page deleted meanwhile, but not one made later at its address", () => {
    visited("/plays", "/lists/party", "/game/1");
    const { unmount } = render(<Back />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/lists/party");
    act(() => markGone("/lists/party"));
    expect(screen.getByRole("link", { name: "Plays" })).toHaveAttribute("href", "/plays");
    unmount();
    visited("/lists/party", "/game/1");
    render(<Back />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/lists/party");
  });

  it("leaves pages that belong together all at once", () => {
    visited("/stats", "/settings", "/settings?section=data");
    render(<Back within={/^\/settings/} />);
    expect(screen.getByRole("link", { name: "Statistics" })).toBeInTheDocument();
    click();
    expect(traverseTo).toHaveBeenCalledWith("k0");
  });

  it("goes one level up, or to the page that led straight here", () => {
    const up = { href: "/settings", label: "Settings" };
    visited("/stats", "/settings", "/settings?section=data");
    const { unmount } = render(<Back to={up} within={/^\/settings/} />);
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    click();
    expect(traverseTo).toHaveBeenCalledWith("k1");
    unmount();
    visited("/stats", "/settings?section=data");
    render(<Back to={up} within={/^\/settings/} />);
    expect(screen.getByRole("link", { name: "Statistics" })).toBeInTheDocument();
  });

  it("uses the fallback for a page opened from outside, and its label for the same page", () => {
    visited("/game/1");
    const list = { href: "/lists/party?token=t", label: "Party games" };
    const { unmount } = render(<Back to={list} />);
    expect(screen.getByRole("link", { name: "Party games" })).toHaveAttribute("href", list.href);
    unmount();
    visited("/lists/party?token=t&q=x", "/game/1");
    render(<Back to={list} />);
    expect(screen.getByRole("link", { name: "Party games" })).toHaveAttribute("href", "/lists/party?token=t&q=x");
  });

  it("uses the fallback in a browser without the Navigation API", () => {
    vi.mocked(usePathname).mockReturnValue("/game/1");
    render(<Back />);
    expect(screen.getByRole("link", { name: "Games" })).toHaveAttribute("href", "/");
  });
});
