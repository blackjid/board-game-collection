import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
import { pickOption } from "@/test/pick-option";
import type { GuestData } from "@/types/player";
import { TrackGuestsDialog } from "./TrackGuestsDialog";

const guest = (name: string, plays: number, namesakes: GuestData["namesakes"] = []): GuestData => ({
  key: name.toLowerCase(),
  name,
  namesakes,
  plays: Array.from({ length: plays }, (_, i) => ({
    rowId: `${name}-${i}`,
    playedAt: "2026-01-01T12:00:00Z",
    gameName: `Game ${i}`,
    others: ["Ann"],
  })),
});

const onClose = vi.fn();
const onTracked = vi.fn();
const sent = (mock: ReturnType<typeof stubFetch>) => {
  const call = mock.mock.calls.find(([, init]) => init?.method === "POST");
  return call && JSON.parse(String(call[1]?.body));
};

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
});
afterEach(() => vi.unstubAllGlobals());

describe("TrackGuestsDialog", () => {
  it("looks one guest up and leaves out the plays that were unticked", async () => {
    const fetchMock = stubFetch({
      "GET /api/players/guests": response({ guests: [guest("Sam", 2)] }),
      "POST /api/players/guests": response({ skipped: 0 }),
    });
    render(<TrackGuestsDialog name="Sam" onClose={onClose} onTracked={onTracked} />);

    fireEvent.click(await screen.findByRole("checkbox", { name: /Game 1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Track Sam" }));

    await waitFor(() => expect(onTracked).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(sent(fetchMock)).toEqual({ guests: [{ name: "Sam", rowIds: ["Sam-0"] }] });
  });

  it("asks who a namesake is before it saves", async () => {
    const fetchMock = stubFetch({ "POST /api/players/guests": response({ skipped: 0 }) });
    render(
      <TrackGuestsDialog
        guests={[guest("Lena", 1), guest("Sam", 3, [{ id: "p1", name: "Sam" }])]}
        onClose={onClose}
        onTracked={onTracked}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Track 2 guests" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose who Sam is");
    expect(sent(fetchMock)).toBeUndefined();

    fireEvent.click(screen.getByRole("combobox"));
    pickOption(await screen.findByRole("option", { name: "The player Sam" }));
    fireEvent.click(screen.getByRole("button", { name: "Track 2 guests" }));

    await waitFor(() => expect(onTracked).toHaveBeenCalled());
    expect(sent(fetchMock)).toEqual({ guests: [{ name: "Lena" }, { name: "Sam", playerId: "p1" }] });
  });

  it("stays open with the reason when it fails", async () => {
    stubFetch({ "POST /api/players/guests": failure("Nope", 409) });
    render(<TrackGuestsDialog guests={[guest("Sam", 1)]} onClose={onClose} onTracked={onTracked} />);

    fireEvent.click(screen.getByRole("button", { name: "Track Sam" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Nope");
    expect(onClose).not.toHaveBeenCalled();
  });
});
