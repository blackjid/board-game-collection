import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { LocationInput } from "./LocationInput";
import { EditPlayDialog } from "./EditPlayDialog";
import { LogPlayDialog } from "./LogPlayDialog";
import type { GamePlayData } from "@/types/play";

global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = vi.fn();

const home = { id: "loc", name: "Home", latitude: 1, longitude: 1 };
const getCurrentPosition = vi.fn();
const arrive = () =>
  act(() =>
    getCurrentPosition.mock.calls[0][0]({ coords: { latitude: 1, longitude: 1 } })
  );
const settle = () => act(async () => {});

describe("LocationInput auto-detect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ locations: [home], players: [] }),
    })) as unknown as typeof fetch;
  });

  it("fills in a nearby location when logging a new play", async () => {
    render(<LogPlayDialog open onOpenChange={vi.fn()} gameId="1" gameName="G" />);
    await settle();
    await arrive();
    expect(screen.getByText("Home")).toBeInTheDocument();
  });

  it("does not detect when editing a play", async () => {
    const play = {
      id: "p",
      playedAt: "2020-01-01T12:00:00Z",
      players: [],
      location: null,
    } as unknown as GamePlayData;
    render(<EditPlayDialog open onOpenChange={vi.fn()} play={play} />);
    await settle();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("ignores a late result after the user changed the field", async () => {
    const onChange = vi.fn();
    render(<LocationInput autoDetect value="" onChange={onChange} />);
    await settle();
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.change(screen.getByPlaceholderText("Enter location name..."), {
      target: { value: "Club" },
    });
    await arrive();
    expect(onChange.mock.calls).toEqual([["Club", null]]);
  });

  it("ignores a late result after the dialog closed", async () => {
    const onChange = vi.fn();
    const { unmount } = render(
      <LocationInput autoDetect value="" onChange={onChange} />
    );
    await settle();
    unmount();
    await arrive();
    expect(onChange).not.toHaveBeenCalled();
  });

  const clickPin = () =>
    fireEvent.click(screen.getByTitle(/current location/i));

  it("applies the pin result when nothing changed", async () => {
    const onChange = vi.fn();
    render(<LocationInput value="" onChange={onChange} />);
    await settle();
    clickPin();
    await arrive();
    expect(onChange).toHaveBeenCalledWith("Home", "loc");
  });

  it("ignores a late pin result after the value changed", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<LocationInput value="" onChange={onChange} />);
    await settle();
    clickPin();
    rerender(<LocationInput value="Club" onChange={onChange} />);
    await arrive();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores a late pin result after the dialog was reopened", async () => {
    const props = { onOpenChange: vi.fn(), gameId: "1", gameName: "G" };
    const { rerender } = render(<LogPlayDialog open {...props} />);
    await settle();
    getCurrentPosition.mockClear(); // drop the auto-detect request
    clickPin();
    rerender(<LogPlayDialog open={false} {...props} />);
    rerender(<LogPlayDialog open {...props} />);
    await settle();
    await arrive(); // the pin request from before the reopen
    expect(screen.queryByText("Home")).not.toBeInTheDocument();
  });
});

describe("LocationInput search", () => {
  it("filters saved locations by what is typed, not by the value it opens with", async () => {
    const cafe = { ...home, id: "cafe", name: "Café Meeple" };
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ locations: [home, cafe] }),
    })) as unknown as typeof fetch;
    render(<LocationInput value="Home" onChange={vi.fn()} />);
    await settle();

    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getByRole("option", { name: "Café Meeple" })).toBeInTheDocument();

    const input = screen.getByPlaceholderText("Enter location name...");
    fireEvent.change(input, { target: { value: "cafe" } });
    expect(screen.getByRole("option", { name: "Café Meeple" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Home" })).not.toBeInTheDocument();
  });

  it.each([
    ["home", ["Home", "loc"]], // the exact name, not "Ana's Home" listed before it
    ["Home 2", ["Home 2", null]], // a new name stays as typed
  ])("takes the right location on Enter after typing %j", async (typed, expected) => {
    const other = { ...home, id: "ana", name: "Ana's Home" };
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ locations: [other, home] }),
    })) as unknown as typeof fetch;
    const onChange = vi.fn();
    function Form() {
      const [value, setValue] = useState("");
      return (
        <LocationInput
          value={value}
          onChange={(name, id) => {
            setValue(name);
            onChange(name, id);
          }}
        />
      );
    }
    render(<Form />);
    await settle();

    fireEvent.click(screen.getByRole("combobox"));
    const input = screen.getByPlaceholderText("Enter location name...");
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(...expected);
  });
});
