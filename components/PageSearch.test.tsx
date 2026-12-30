import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PageSearch } from "./PageSearch";

const games = [
  { id: "1", name: "Azul", image: null, rating: 7.7, plays: 5 },
  { id: "2", name: "7 Wonders", image: null, rating: 7.6, plays: 0 },
  { id: "3", name: "Queen's Azul", image: null, rating: null, plays: 0 },
];
const stub = (response: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(response));
const open = (withPlays = false) => {
  render(
    <>
      <main id="content">The page</main>
      <PageSearch withPlays={withPlays} />
    </>
  );
  fireEvent.click(screen.getByRole("button", { name: "Open search" }));
  return screen.getByRole("textbox", { name: "Search games" });
};
const links = () => screen.queryAllByRole("link").map((link) => link.getAttribute("href"));

describe("PageSearch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("finds games over the page, and leaves it as it was", async () => {
    stub(async () => Response.json({ games }));
    const input = open();
    expect(input).toHaveFocus();
    await screen.findByText("Azul");
    expect(document.getElementById("content")).toHaveAttribute("inert");

    fireEvent.change(input, { target: { value: "azul" } });
    // The one that starts with it first; no plays outside the plays page
    expect(links()).toEqual(["/game/1", "/game/3"]);
    fireEvent.change(input, { target: { value: "xyz" } });
    expect(within(screen.getByRole("region")).getByText("No game called “xyz”.")).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(document.getElementById("content")).not.toHaveAttribute("inert");
  });

  it("offers the plays of the games found, on the plays page", async () => {
    stub(async () => Response.json({ games }));
    const input = open(true);
    await screen.findByText("Azul");
    expect(links()).toHaveLength(3);
    fireEvent.change(input, { target: { value: "azul" } });
    expect(links()).toEqual(["/game/1", "/game/3", "/plays?game=1"]);
    expect(screen.getByText("5 plays")).toBeInTheDocument();
  });

  it("says when the games could not be loaded, and tries again", async () => {
    stub(async () => new Response("{}", { status: 500 }));
    open();
    const retry = await screen.findByRole("button", { name: /again|retry/i });
    stub(async () => Response.json({ games }));
    fireEvent.click(retry);
    expect(await screen.findByText("Azul")).toBeInTheDocument();
  });
});
