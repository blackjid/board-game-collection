import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { useState } from "react";
import { PlayerInput } from "./PlayerInput";
import { ContributorSelector } from "./ContributorSelector";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const players = [
  { id: "a", displayName: "Ana", firstName: null, lastName: null },
  { id: "b", displayName: "Andy", firstName: null, lastName: null },
];

function stubPlayers(found: typeof players = players) {
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: true,
    status: 200,
    json: async () =>
      init?.method === "POST"
        ? { player: { id: "n", displayName: "Zed" } }
        : { players: found },
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function Player({ onChange }: { onChange: (...args: unknown[]) => void }) {
  const [value, setValue] = useState("");
  return (
    <PlayerInput
      value={value}
      onChange={(...args) => {
        setValue(args[0]);
        onChange(...args);
      }}
    />
  );
}

const open = () => {
  fireEvent.click(screen.getByRole("combobox"));
  return screen.getByPlaceholderText("Search players...") as HTMLInputElement;
};
// As a browser does it: Base UI tells typing from autofill by `inputType`
const type = (input: HTMLInputElement, value: string) =>
  fireEvent.input(input, { target: { value }, inputType: "insertText" });
const press = (input: HTMLInputElement, key: string) => fireEvent.keyDown(input, { key });
const highlighted = () => {
  const item = document.querySelector("[role=option][data-highlighted]");
  // Screen readers are told about the same item
  expect(
    screen.getByPlaceholderText("Search players...").getAttribute("aria-activedescendant")
  ).toBe(item?.id ?? null);
  return item?.textContent ?? null;
};
const highlightCount = () =>
  document.querySelectorAll("[role=option][data-highlighted]").length;
const answered = () => screen.findByRole("option", { name: "Ana" });

afterEach(() => vi.unstubAllGlobals());

describe("picker keyboard", () => {
  it("highlights the first item and moves with the arrows without wrapping", async () => {
    stubPlayers();
    const onChange = vi.fn();
    render(<Player onChange={onChange} />);
    const input = open();
    type(input, "An");
    expect(highlighted()).toBe('Add "An" as guest');
    await answered();
    // The answer arrives: the highlight stays on its item
    expect(highlighted()).toBe('Add "An" as guest');
    type(input, "And");
    expect(highlighted()).toBe("Ana");
    // Offered only once "And" has been answered
    await screen.findByRole("option", { name: /as tracked player/ });

    press(input, "ArrowUp");
    expect(highlighted()).toBe("Ana");
    press(input, "ArrowDown");
    expect(highlighted()).toBe("Andy");
    expect(highlightCount()).toBe(1);
    press(input, "Enter");

    expect(onChange).toHaveBeenLastCalledWith("Andy", "b", false);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it.each([
    ["Zara", []],
    ["An", players],
  ])("still adds %j as a guest on Enter once the answer is in", async (name, found) => {
    stubPlayers(found);
    const onChange = vi.fn();
    render(<Player onChange={onChange} />);
    const input = open();
    type(input, name);
    await screen.findByRole("option", { name: /as tracked player/ });
    expect(highlighted()).toBe(`Add "${name}" as guest`);
    expect(highlightCount()).toBe(1);
    press(input, "Enter");
    expect(onChange).toHaveBeenLastCalledWith(name, null, true);
  });

  it("keeps an arrowed-to item when results arrive, and takes the hovered one", async () => {
    stubPlayers();
    const onChange = vi.fn();
    render(<Player onChange={onChange} />);
    const input = open();
    type(input, "An");
    await answered();
    const andy = screen.getByRole("option", { name: "Andy" });
    fireEvent.pointerMove(andy);
    fireEvent.mouseMove(andy);
    expect(highlighted()).toBe("Andy");
    expect(input).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Andy" }).id
    );
    press(input, "ArrowUp");
    expect(highlighted()).toBe("Ana");
    expect(highlightCount()).toBe(1);
    // Picking by pointer: the box's own value must not overwrite the choice
    fireEvent.click(andy);
    expect(onChange).toHaveBeenLastCalledWith("Andy", "b", false);
  });

  it("leaves Enter to an IME that is composing", () => {
    stubPlayers();
    const onChange = vi.fn();
    render(<Player onChange={onChange} />);
    const input = open();
    type(input, "Zed");
    onChange.mockClear();
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("goes back to the first item when the highlighted one is the last to go", async () => {
    const fetchMock = stubPlayers([players[0]]);
    const onChange = vi.fn();
    render(<Player onChange={onChange} />);
    const input = open();
    type(input, "An");
    await answered();
    // The next search stays in flight
    fetchMock.mockImplementation(() => new Promise<never>(() => {}));
    type(input, "Anx");
    expect(highlighted()).toBe("Ana");
    // The reload hides the only result
    await screen.findByText("Searching...");
    await waitFor(() => expect(highlighted()).toBe('Add "Anx" as guest'));
  });

  it("retries a failed search with Enter on the button", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({ error: "Search down" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    render(<Player onChange={onChange} />);
    type(open(), "Ana");
    const retry = await screen.findByRole("button", { name: "Retry" });
    onChange.mockClear();
    // Also after a row was arrowed to or hovered
    const input = screen.getByPlaceholderText("Search players...") as HTMLInputElement;
    press(input, "ArrowDown");
    fireEvent.mouseMove(screen.getByRole("option", { name: /as guest/ }));
    // Not prevented: the browser clicks the button
    expect(fireEvent.keyDown(retry, { key: "Enter" })).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("goes back to the search box when Retry is used", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))
    );
    render(<Player onChange={vi.fn()} />);
    const input = open();
    type(input, "Ana");
    const retry = await screen.findByRole("button", { name: "Retry" });
    retry.focus();
    fireEvent.click(retry);
    expect(input).toHaveFocus();
  });

  it("does not take a result of older typing on Enter", async () => {
    stubPlayers();
    const onChange = vi.fn();
    render(<Player onChange={onChange} />);
    const input = open();
    type(input, "An");
    await answered();

    type(input, "Anx");
    expect(highlighted()).toBe("Ana");
    press(input, "Enter");

    expect(onChange).toHaveBeenLastCalledWith("Anx", null, false);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("adds a guest with the create item", async () => {
    stubPlayers();
    const onChange = vi.fn();
    render(<Player onChange={onChange} />);
    const input = open();
    type(input, "Zed");
    press(input, "Enter");
    expect(onChange).toHaveBeenLastCalledWith("Zed", null, true);
  });

  it("creates a contributor from the keyboard", async () => {
    const fetchMock = stubPlayers();
    const onChange = vi.fn();
    render(<ContributorSelector value={null} onChange={onChange} />);
    const input = open();
    type(input, "Zed");
    await answered();
    expect(highlighted()).toBe("Not specified");
    press(input, "ArrowDown");
    press(input, "ArrowDown");
    press(input, "ArrowDown");
    expect(highlighted()).toBe('Create "Zed"');
    press(input, "Enter");

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ id: "n", displayName: "Zed" })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/players",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("scrolls the heading back into view on its first item", async () => {
    stubPlayers();
    const scrolled: (string | null)[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.textContent);
    };
    try {
      render(<Player onChange={vi.fn()} />);
      const input = open();
      type(input, "An");
      await answered();
      press(input, "Home");
      press(input, "ArrowDown");
      scrolled.length = 0;
      press(input, "ArrowUp");
      expect(scrolled).toEqual(["Existing Players", "Ana"]);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it("types a space in an empty box instead of choosing", () => {
    const onChange = vi.fn();
    render(<ContributorSelector value={{ id: "a", displayName: "Ana" }} onChange={onChange} />);
    const input = open();
    // Not prevented: the browser types it
    expect(fireEvent.keyDown(input, { key: " " })).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("closes only the search on Escape in a dialog, keeping what was typed", async () => {
    stubPlayers();
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>Play</DialogTitle>
          <DialogDescription>Players</DialogDescription>
          <Player onChange={vi.fn()} />
        </DialogContent>
      </Dialog>
    );
    const trigger = screen.getByRole("combobox");
    const input = open();
    await act(async () => {});
    type(input, "Zed");
    press(input, "Escape");

    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(trigger).toHaveTextContent("Zed");
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("closes only the search on the first press on a dialog's overlay", async () => {
    stubPlayers();
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>Play</DialogTitle>
          <DialogDescription>Players</DialogDescription>
          <Player onChange={vi.fn()} />
        </DialogContent>
      </Dialog>
    );
    const overlay = document.querySelector("[data-slot=dialog-overlay]")!;
    const pressOverlay = () => {
      fireEvent.pointerDown(overlay, { pointerType: "mouse" });
      fireEvent.mouseDown(overlay);
      fireEvent.pointerUp(overlay, { pointerType: "mouse" });
      fireEvent.mouseUp(overlay);
      fireEvent.click(overlay, { detail: 1 });
    };
    open();
    await act(async () => {});
    pressOverlay();

    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    expect(onOpenChange).not.toHaveBeenCalled();

    pressOverlay();
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
  });

  it("does not submit a surrounding form", async () => {
    stubPlayers([]);
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Player onChange={vi.fn()} />
      </form>
    );
    const input = open();
    // In a portal, so outside the form's DOM
    expect(input.form).toBeNull();
    // And prevented, so it submits nothing wherever the box is, result or not
    expect(press(input, "Enter")).toBe(false);
    type(input, "Zed");
    expect(press(input, "Enter")).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
