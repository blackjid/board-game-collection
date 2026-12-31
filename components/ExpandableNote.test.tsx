import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ExpandableNote } from "./ExpandableNote";

const heights = (scroll: number, client: number) => {
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) {
    return this.isConnected ? scroll : 0;
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return this.isConnected ? client : 0;
  });
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ExpandableNote", () => {
  it("opens a note that is cut, and closes it again", () => {
    // A browser also reports the node that the button replaced
    const seen: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class {
      constructor(run: () => void) { seen.push(run); }
      observe() {}
      disconnect() {}
    });
    heights(100, 40);
    render(<ExpandableNote>A long note</ExpandableNote>);
    seen[0]();

    const note = screen.getByRole("button", { name: /A long note/ });
    expect(note).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(note);
    expect(note).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(note);
    expect(note).toHaveAttribute("aria-expanded", "false");
  });

  it("is plain text when all of it shows", () => {
    heights(40, 40);
    render(<ExpandableNote>Short</ExpandableNote>);
    expect(screen.getByText("Short")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
