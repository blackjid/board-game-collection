import { describe, it, expect } from "vitest";
import { toListGame } from "./game-data";
import { gameData } from "@/test/factories";

describe("toListGame", () => {
  const full = gameData({
    description: "long text",
    availableImages: ["a.jpg"],
    componentImages: ["b.jpg"],
    expandsGames: [{ id: "2", name: "Base", thumbnail: "t.jpg", inCollection: true }],
  });

  it("drops what no list view shows", () => {
    const slim = toListGame(full);

    for (const key of ["description", "availableImages", "componentImages", "expansions", "requiredBy"]) {
      expect(slim).not.toHaveProperty(key);
    }
    expect(slim.expandsGames).toEqual([{ id: "2", name: "Base", inCollection: true }]);
  });

  it("does not bring back redacted contributor keys", () => {
    expect(toListGame(full)).not.toHaveProperty("contributor");
    expect(toListGame(full)).not.toHaveProperty("contributorId");
    expect(toListGame({ ...full, contributor: null }).contributor).toBeNull();
  });
});
