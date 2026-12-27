import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { usePagedPlays } from "./use-paged-plays";
import { response, stubFetch } from "@/test/http";
import type { GamePlayData, GamePlayPage } from "@/types/play";

const ALL = ["a", "b", "c", "d", "e"].map((id) => ({ id }) as GamePlayData);

/** A server holding `rows`, with the row's index as its cursor */
const pageOf = (rows: GamePlayData[], from: number, limit: number): GamePlayPage => ({
  items: rows.slice(from, from + limit),
  nextCursor: from + limit < rows.length ? String(from + limit) : null,
  total: rows.length,
});

function server(rows: () => GamePlayData[]) {
  stubFetch().mockImplementation(async (url) => {
    const params = new URL(String(url), "http://x").searchParams;
    const page = pageOf(rows(), Number(params.get("cursor")), Number(params.get("limit")));
    return response({ plays: page.items, nextCursor: page.nextCursor, total: page.total });
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("usePagedPlays", () => {
  it("keeps the loaded pages, freshly fetched, when the server data changes", async () => {
    let rows = ALL;
    server(() => rows);
    const { result, rerender } = renderHook(({ first }) => usePagedPlays(first, 2), {
      initialProps: { first: pageOf(ALL, 0, 2) },
    });
    const ids = () => result.current.plays.map((p) => p.id).join("");

    await act(async () => result.current.loadMore());
    expect(ids()).toBe("abcd");

    act(() => result.current.remove("c"));
    expect(ids()).toBe("abd");
    expect(result.current.total).toBe(4);

    // router.refresh() after an edit on the second page
    rows = ALL.filter((p) => p.id !== "c").map((p) => ({ ...p, notes: "edited" }));
    rerender({ first: pageOf(rows, 0, 2) });

    await waitFor(() => expect(result.current.plays[2]?.notes).toBe("edited"));
    expect(ids()).toBe("abd");
    expect(result.current.hasMore).toBe(true);
  });

  it("starts over from the server's page when the filter changes", async () => {
    server(() => ALL);
    const { result, rerender } = renderHook(
      ({ first, player }) => usePagedPlays(first, 2, undefined, player),
      { initialProps: { first: pageOf(ALL, 0, 2), player: undefined as string | undefined } }
    );
    await act(async () => result.current.loadMore());
    expect(result.current.plays).toHaveLength(4);

    rerender({ first: pageOf(ALL.slice(3), 0, 2), player: "p" });

    await waitFor(() => expect(result.current.plays.map((p) => p.id)).toEqual(["d", "e"]));
  });

  it("keeps the pages fetched before a later one fails", async () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ id: String(i) }) as GamePlayData);
    stubFetch().mockImplementation(async (url) => {
      const params = new URL(String(url), "http://x").searchParams;
      if (params.get("cursor") === "102") throw new Error("Down");
      const page = pageOf(many, Number(params.get("cursor")), Number(params.get("limit")));
      return response({ plays: page.items, nextCursor: page.nextCursor, total: page.total });
    });
    const first = pageOf(many, 0, 2);
    const { result } = renderHook(() => usePagedPlays(first, 2));

    let outcome: { error: unknown } | null = null;
    await act(async () => {
      outcome = await result.current.loadTo(250);
    });

    expect(result.current.plays).toHaveLength(102);
    expect(outcome).toEqual({ error: expect.any(Error) });
  });

  /** A fetch whose answers are sent by hand, oldest first */
  function held() {
    const waiting: ((response: Response) => void)[] = [];
    const mock = stubFetch();
    mock.mockImplementation(() => new Promise<Response>((resolve) => waiting.push(resolve)));
    const answer = (page: GamePlayPage, index = 0) =>
      act(async () =>
        waiting.splice(index, 1)[0](
          response({ plays: page.items, nextCursor: page.nextCursor, total: page.total })
        )
      );
    return { mock, answer };
  }

  const mount = () =>
    renderHook(({ first }) => usePagedPlays(first, 2), {
      initialProps: { first: pageOf(ALL, 0, 2) },
    });
  const shown = (result: ReturnType<typeof mount>["result"]) =>
    result.current.plays.map((p) => p.id).join("");

  it("ignores a load that a refresh has superseded", async () => {
    const { answer } = held();
    const { result, rerender } = mount();
    act(() => result.current.loadMore());

    // Shown count still fits in the fresh first page: nothing more to fetch
    const fresh = [{ id: "z" } as GamePlayData, ...ALL];
    await act(async () => rerender({ first: pageOf(fresh, 0, 2) }));
    await answer(pageOf(ALL, 2, 2));

    expect(shown(result)).toBe("za");
    expect(result.current.total).toBe(6);
    expect(result.current.loading).toBe(false);
  });

  it("keeps one copy, the newer, of a play that comes again", async () => {
    const { answer } = held();
    const { result } = mount();
    act(() => result.current.loadMore());

    // "b" moved to an older date meanwhile
    await answer(pageOf([{ ...ALL[1], notes: "moved" }, ALL[2]], 0, 2));

    expect(shown(result)).toBe("abc");
    expect(result.current.plays[1].notes).toBe("moved");
  });

  it("asks again when a delete overlaps a load, so the total is right", async () => {
    const { mock, answer } = held();
    const { result } = mount();
    act(() => result.current.loadMore());
    act(() => result.current.remove("a"));

    // The first answer was counted before the delete
    await answer(pageOf(ALL, 2, 2));
    expect(mock).toHaveBeenCalledTimes(2);
    await answer({ ...pageOf(ALL, 2, 2), total: 4 });

    expect(shown(result)).toBe("bcd");
    expect(result.current.total).toBe(4);
  });

  it("does not count a delete twice when the server data already lacks it", async () => {
    const { result, rerender } = mount();
    await act(async () => rerender({ first: pageOf(ALL.slice(1), 0, 2) }));

    act(() => result.current.remove("a"));

    expect(result.current.total).toBe(4);
  });

  it("corrects the total of server data rendered before a delete", async () => {
    const { result, rerender } = mount();
    act(() => result.current.remove("a"));

    await act(async () => rerender({ first: pageOf(ALL, 0, 2) }));

    expect(shown(result)).toBe("b");
    expect(result.current.total).toBe(4);
  });

  it("shows the fresh first page when later pages fail to refresh", async () => {
    server(() => ALL);
    const { result, rerender } = mount();
    await act(async () => result.current.loadMore());
    act(() => result.current.remove("a"));

    stubFetch().mockRejectedValue(new Error("down"));
    const fresh = ALL.map((p) => ({ ...p, notes: "fresh" }));
    await act(async () => rerender({ first: pageOf(fresh, 0, 2) }));

    await waitFor(() => expect(shown(result)).toBe("b"));
    expect(result.current.plays[0].notes).toBe("fresh");
    expect(result.current.total).toBe(4);
    expect(result.current.hasMore).toBe(true);
  });
});
