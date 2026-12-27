// Dialogs reset when reopened or given another item, never on a plain re-render
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { renderHook } from "@testing-library/react";
import { EditPlayDialog } from "./EditPlayDialog";
import { GameSelectorDialog } from "./GameSelectorDialog";
import { useIsMobile } from "@/hooks/use-mobile";
import type { GamePlayData } from "@/types/play";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

afterEach(() => vi.unstubAllGlobals());

const play = (id: string, notes: string) =>
  ({
    id,
    notes,
    playedAt: "2026-01-01T12:00:00.000Z",
    location: null,
    savedLocationId: null,
    duration: null,
    players: [{ name: "Ana", playerId: null, isWinner: false }],
  }) as unknown as GamePlayData;

describe("Edit Play", () => {
  it("keeps typing across re-renders, and starts over for another play or a reopen", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const first = play("1", "first");
    const dialog = (open: boolean, p: GamePlayData) => (
      <EditPlayDialog open={open} onOpenChange={vi.fn()} play={p} />
    );
    const { rerender } = render(dialog(true, first));
    const notes = () => screen.getByDisplayValue(/first|second|typed/) as HTMLInputElement;

    fireEvent.change(notes(), { target: { value: "typed" } });
    rerender(dialog(true, first));
    expect(notes().value).toBe("typed");

    rerender(dialog(false, first));
    rerender(dialog(true, first));
    expect(notes().value).toBe("first");

    rerender(dialog(true, play("2", "second")));
    expect(notes().value).toBe("second");
  });
});

describe("GameSelectorDialog", () => {
  it("keeps the filter across re-renders and clears it on reopen", () => {
    const dialog = (open: boolean) => (
      <GameSelectorDialog
        open={open}
        onOpenChange={vi.fn()}
        mode="multi"
        onSelect={vi.fn()}
        collectionGames={[]}
      />
    );
    const { rerender } = render(dialog(true));
    const filter = () => screen.getAllByRole("textbox")[0] as HTMLInputElement;

    fireEvent.change(filter(), { target: { value: "azul" } });
    rerender(dialog(true));
    expect(filter().value).toBe("azul");

    rerender(dialog(false));
    rerender(dialog(true));
    expect(filter().value).toBe("");
  });
});

describe("useIsMobile", () => {
  it("is unknown on the server, then follows the window", () => {
    let notify = () => {};
    vi.stubGlobal("matchMedia", () => ({
      addEventListener: (_: string, listener: () => void) => (notify = listener),
      removeEventListener: () => {},
    }));
    const Probe = () => <p>{String(useIsMobile())}</p>;
    expect(renderToString(<Probe />)).toBe("<p>undefined</p>");

    vi.stubGlobal("innerWidth", 1024);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
    act(() => {
      vi.stubGlobal("innerWidth", 500);
      notify();
    });
    expect(result.current).toBe(true);
  });
});
