import { describe, it, expect, vi, afterEach } from "vitest";
import { pageMetadata, summarize } from "./page-metadata";

afterEach(() => vi.unstubAllEnvs());

describe("pageMetadata", () => {
  it("builds URLs from BASE_URL at call time, and none without it", () => {
    vi.stubEnv("BASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
    expect(pageMetadata({ title: "A", path: "/a" }).alternates).toBeUndefined();

    vi.stubEnv("BASE_URL", "https://games.example.test/");
    expect(pageMetadata({ title: "A", path: "/a" }).openGraph).toMatchObject({
      url: "https://games.example.test/a",
    });
  });
});

describe("summarize", () => {
  it("flattens and cuts at a word", () => {
    expect(summarize("  one\n two ")).toBe("one two");
    expect(summarize("alpha beta gamma", 12)).toBe("alpha beta…");
    expect(summarize("")).toBeUndefined();
    expect(summarize(null)).toBeUndefined();
  });
});
