import { describe, it, expect, vi, afterEach } from "vitest";
import { getBaseUrl } from "./base-url";

describe("getBaseUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  const set = (current: string, legacy: string) => {
    vi.stubEnv("BASE_URL", current);
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", legacy);
  };

  it("prefers BASE_URL and drops the trailing slash", () => {
    set("https://new.example.com/", "https://old.example.com");
    expect(getBaseUrl()).toBe("https://new.example.com");
  });

  it("falls back to the old name", () => {
    set("", "https://old.example.com");
    expect(getBaseUrl()).toBe("https://old.example.com");
  });

  it.each(["games.example.com", "localhost:3000", "javascript:alert(1)", "http://"])(
    "treats %s as unset",
    (value) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      set(value, "");
      expect(getBaseUrl()).toBe("");
      set(value, "http://old.example.com");
      expect(getBaseUrl()).toBe("http://old.example.com");
    }
  );

  it("warns about a bad value once", async () => {
    vi.resetModules();
    const fresh = await import("./base-url");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    warn.mockClear();
    set("nonsense", "");

    fresh.getBaseUrl();
    fresh.getBaseUrl();

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("is empty when neither is set", () => {
    set("", "");
    expect(getBaseUrl()).toBe("");
  });
});
