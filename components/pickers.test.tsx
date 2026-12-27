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

function stubPlayers() {
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: true,
    status: 200,
    json: async () =>
      init?.method === "POST" ? { player: { id: "n", displayName: "Zed" } } : { players },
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
const highlighted = () =>
  document.querySelector("[role=option][data-highlighted]")?.textContent ?? null;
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
    // The answer arrives: the first item takes the highlight
    expect(highlighted()).toBe("Ana");
    type(input, "And");
    expect(highlighted()).toBe("Ana");
    // Offered only once "And" has been answered
    await screen.findByRole("option", { name: /as tracked player/ });

    press(input, "ArrowUp");
    expect(highlighted()).toBe("Ana");
    press(input, "ArrowDown");
    expect(highlighted()).toBe("Andy");
    press(input, "Enter");

    expect(onChange).toHaveBeenLastCalledWith("Andy", "b", false);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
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

  it("does not submit a surrounding form on Enter", async () => {
    stubPlayers();
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Player onChange={vi.fn()} />
      </form>
    );
    const input = open();
    // In a portal, so a browser finds no form to submit
    expect(input.form).toBeNull();
    type(input, "Zed");
    press(input, "Enter");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
