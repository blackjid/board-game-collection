import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  COOKIE_PREFIX,
  UI_DEFAULTS,
  saveUIPreference,
} from "./cookies";

describe("cookies", () => {
  // Store original document.cookie
  let originalCookie: PropertyDescriptor | undefined;

  beforeEach(() => {
    // Save original cookie descriptor
    originalCookie = Object.getOwnPropertyDescriptor(document, "cookie");

    // Mock document.cookie
    let cookieStore = "";
    Object.defineProperty(document, "cookie", {
      configurable: true,
      get: () => cookieStore,
      set: (value: string) => {
        // Parse and store cookie (simplified - just append)
        const [cookiePart] = value.split(";");
        const [key] = cookiePart.split("=");

        // Remove existing cookie with same key if present
        const cookies = cookieStore.split(";").filter((c) => {
          const [existingKey] = c.trim().split("=");
          return existingKey !== key;
        });

        cookies.push(cookiePart);
        cookieStore = cookies.filter(Boolean).join("; ");
      },
    });
  });

  afterEach(() => {
    // Restore original cookie
    if (originalCookie) {
      Object.defineProperty(document, "cookie", originalCookie);
    }
  });

  describe("constants", () => {
    it("should have correct COOKIE_PREFIX", () => {
      expect(COOKIE_PREFIX).toBe("bgc_");
    });

    it("should have correct UI_DEFAULTS", () => {
      expect(UI_DEFAULTS).toEqual({
        viewMode: "card",
        cardSize: 6,
      });
    });
  });

  describe("saveUIPreference", () => {
    it("should save viewMode to cookie", () => {
      saveUIPreference("viewMode", "list");
      expect(document.cookie).toContain(`${COOKIE_PREFIX}viewMode=list`);
    });

    it("should save cardSize to cookie", () => {
      saveUIPreference("cardSize", 10);
      expect(document.cookie).toContain(`${COOKIE_PREFIX}cardSize=10`);
    });

    it("should overwrite existing cookie value", () => {
      saveUIPreference("viewMode", "card");
      saveUIPreference("viewMode", "table");
      expect(document.cookie).toContain(`${COOKIE_PREFIX}viewMode=table`);
    });
  });
});
