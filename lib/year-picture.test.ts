import { describe, it, expect } from "vitest";
import { packShelf } from "./year-picture";
import { boxScale, nameSome } from "./year-shelf";

describe("boxScale", () => {
  it("grows with the plays, up to the tallest box", () => {
    expect(boxScale(1, 1)).toBe(1);
    expect(boxScale(2, 4)).toBeGreaterThan(1);
    for (const most of [2, 10, 500]) expect(boxScale(most, most)).toBeLessThanOrEqual(2.31);
  });
});

describe("nameSome", () => {
  it.each([
    [[], ""],
    [["Ann"], "Ann"],
    [["Ann", "Bo"], "Ann and Bo"],
    [["Ann", "Bo", "Cy"], "Ann, Bo and Cy"],
    [["Ann", "Bo", "Cy", "Di", "Ed"], "Ann, Bo, Cy and 2 more"],
  ])("writes %j", (names, text) => {
    expect(nameSome(names)).toBe(text);
  });
});

describe("packShelf", () => {
  it.each([1, 7, 41, 80])("fits %i boxes without overlaps", (count) => {
    const sizes = Array.from({ length: count }, (_, i) => ({ width: 40 + (i % 5) * 20, height: 50 + (i % 3) * 30 }));

    const { boxes, boards } = packShelf(sizes, 952, 900);

    expect(boxes).toHaveLength(count);
    expect(boards.at(-1)).toBeLessThanOrEqual(900);
    boxes.forEach((box, i) => {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.left + box.width).toBeLessThanOrEqual(952.01);
      expect(box.bottom - box.height).toBeGreaterThanOrEqual(-0.01);
      const next = boxes[i + 1];
      if (next?.bottom === box.bottom) expect(next.left).toBeGreaterThan(box.left + box.width);
    });
  });
});
