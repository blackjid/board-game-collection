// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { XmlApi2Client } from "./xmlapi2-client";

describe("BGG ids in request URLs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ["a plain call", {}, "id=1%26versions%3D1,2&stats=1"],
    ["a call with versions", { versions: true }, "id=1%26versions%3D1,2&stats=1&versions=1"],
  ])("are encoded by %s", async (_, options, query) => {
    const fetch = vi.fn().mockImplementation(async () => new Response("<items></items>"));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await new XmlApi2Client("token").getGamesDetails(["1&versions=1", "2"], options);

    expect(fetch.mock.calls[0][0]).toBe(`https://boardgamegeek.com/xmlapi2/thing?${query}`);
  });
});
