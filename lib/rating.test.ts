import { describe, it, expect } from "vitest";
import { ratingTextClass } from "./rating";

describe("ratingTextClass", () => {
  it.each([
    [4.9, 1],
    [5, 2],
    [5.9, 2],
    [6, 3],
    [6.96, 4],
    [7.9, 4],
    [8, 5],
  ])("gives %s level %s", (rating, level) => {
    expect(ratingTextClass(rating)).toBe(`text-rating-${level}`);
  });
});
