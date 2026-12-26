import { describe, it, expect, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { CardStack } from "./SwipeCard";
import type { PickGame } from "@/lib/picker";

const game = { id: "a", name: "Azul", categories: [], mechanics: [] } as unknown as PickGame;

async function swipe(x: number, y: number) {
  const handlers = { onSwipeLeft: vi.fn(), onSwipeRight: vi.fn(), onSwipeUp: vi.fn() };
  const { unmount } = render(
    <CardStack games={[game]} index={0} upLabel="Must play" {...handlers}>
      done
    </CardStack>
  );
  const card = screen.getByRole("heading", { name: "Azul" });
  fireEvent.mouseDown(card, { clientX: 0, clientY: 0 });
  fireEvent.mouseMove(card, { clientX: x, clientY: y });
  const labelled = !!screen.queryByText("Must play");
  await act(async () => {
    fireEvent.mouseUp(card);
  });
  unmount();
  const called = Object.entries(handlers).filter(([, fn]) => fn.mock.calls.length > 0);
  return { labelled, called: called.map(([name]) => name) };
}

describe("swiping a card", () => {
  it("counts a mostly upward swipe as up", async () => {
    expect(await swipe(50, -120)).toEqual({ labelled: true, called: ["onSwipeUp"] });
  });

  it("never counts a diagonal as up", async () => {
    expect(await swipe(90, -100)).toEqual({ labelled: false, called: [] });
    expect(await swipe(130, -130)).toEqual({ labelled: false, called: ["onSwipeRight"] });
    expect(await swipe(-130, -130)).toEqual({ labelled: false, called: ["onSwipeLeft"] });
  });
});
