// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { XmlApi2Client } from "./xmlapi2-client";

describe("BGG ids in request URLs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ["getGamesDetails", (c: XmlApi2Client) => c.getGamesDetails(["1&versions=1", "2"]), "id=1%26versions%3D1,2&stats=1"],
    ["getGalleryImages", (c: XmlApi2Client) => c.getGalleryImages("1&x=2"), "id=1%26x%3D2&versions=1"],
  ])("are encoded by %s", async (_, call, query) => {
    const fetch = vi.fn().mockImplementation(async () => new Response("<items></items>"));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await call(new XmlApi2Client("token"));

    expect(fetch.mock.calls[0][0]).toBe(`https://boardgamegeek.com/xmlapi2/thing?${query}`);
  });
});
