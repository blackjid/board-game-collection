// @vitest-environment node
import { describe, it, expect } from "vitest";
import { isCrossSite, isSameOrigin } from "./same-origin";

const request = (headers: Record<string, string>) => new Request("http://app.test/x", { headers });

describe("same-origin checks", () => {
  it.each<[Record<string, string>, boolean]>([
    [{ "sec-fetch-site": "same-origin" }, true],
    [{ "sec-fetch-site": "cross-site" }, false],
    [{ "sec-fetch-site": "same-site" }, false],
    [{ "sec-fetch-site": "none" }, false],
    [{ origin: "http://app.test", host: "app.test" }, true],
    [{ origin: "https://app.test", host: "internal:3000", "x-forwarded-host": "app.test" }, true],
    [{ origin: "http://evil.test", host: "app.test" }, false],
    [{ origin: "null", host: "app.test" }, false],
    [{ host: "app.test" }, false],
  ])("isSameOrigin(%j) is %s", (headers, expected) => {
    expect(isSameOrigin(request(headers))).toBe(expected);
  });

  it("should only call another site's request cross-site", () => {
    expect(isCrossSite(request({ "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(isCrossSite(request({ "sec-fetch-site": "none" }))).toBe(false);
    expect(isCrossSite(request({}))).toBe(false);
  });
});
