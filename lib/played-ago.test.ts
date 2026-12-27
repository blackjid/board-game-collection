import { describe, expect, it } from "vitest";
import { playedAgo } from "./played-ago";

describe("playedAgo", () => {
  const now = Date.parse("2026-12-27T22:00:00Z");

  it.each([
    [null, "Never played"],
    ["2026-12-27T00:00:00Z", "Today"],
    ["2026-12-26T23:00:00Z", "Yesterday"],
    ["2026-12-20T12:00:00Z", "7 days ago"],
    ["2026-11-22T12:00:00Z", "5 weeks ago"],
    ["2026-09-27T12:00:00Z", "3 months ago"],
    ["2023-12-01T12:00:00Z", "3 years ago"],
  ])("%s is %s", (date, words) => {
    expect(playedAgo(date, now)).toBe(words);
  });
});
