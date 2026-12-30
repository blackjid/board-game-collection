import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api-client";
import { useFrequentPlayers } from "./use-frequent-players";

const person = (id: string, playCount: number) => ({ id, displayName: id, playCount });

describe("useFrequentPlayers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks only when wanted, and puts who plays most first", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ players: [person("ann", 1), person("bo", 9)] });
    const { result, rerender } = renderHook(({ wanted }) => useFrequentPlayers(wanted), {
      initialProps: { wanted: false },
    });
    expect(apiFetch).not.toHaveBeenCalled();

    rerender({ wanted: true });
    await waitFor(() => expect(result.current.map((p) => p.id)).toEqual(["bo", "ann"]));
  });

  it("shows nobody when it fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useFrequentPlayers(true));
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(result.current).toEqual([]);
  });
});
