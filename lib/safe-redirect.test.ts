import { describe, it, expect } from "vitest";
import { getSafeRedirect } from "./safe-redirect";

describe("getSafeRedirect", () => {
  it.each(["/", "/plays", "/lists/a?token=x&b=1#top"])("should keep %j", (path) => {
    expect(getSafeRedirect(path)).toBe(path);
  });

  it.each([
    null,
    "",
    "plays",
    "https://evil.com",
    "javascript:alert(1)",
    "//evil.com",
    "/\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "/\r\\evil.com",
    "/.//evil.com",
    "/a/..//evil.com",
    "//",
  ])("should send %j to the home page", (target) => {
    expect(getSafeRedirect(target)).toBe("/");
  });
});
