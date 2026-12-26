import { describe, it, expect } from "vitest";
import { canViewCollection, isShareTokenValid } from "./visibility";

const collection = (overrides = {}) => ({
  isPublic: false,
  isPrimary: false,
  shareToken: "secret-token" as string | null,
  ...overrides,
});

describe("canViewCollection", () => {
  it("hides a private collection from anonymous visitors", () => {
    expect(canViewCollection(collection(), null)).toBe(false);
  });

  it("shows public and primary collections to anyone", () => {
    expect(canViewCollection(collection({ isPublic: true }), null)).toBe(true);
    expect(canViewCollection(collection({ isPrimary: true }), null)).toBe(true);
  });

  it("shows everything to any logged-in user", () => {
    expect(canViewCollection(collection(), { role: "user" })).toBe(true);
  });

  it("accepts only the exact share token", () => {
    expect(canViewCollection(collection(), null, "secret-token")).toBe(true);
    expect(canViewCollection(collection(), null, "secret-tokeX")).toBe(false);
    expect(canViewCollection(collection(), null, "secret")).toBe(false);
    expect(canViewCollection(collection(), null, "")).toBe(false);
  });

  it("never matches when sharing is off", () => {
    const off = collection({ shareToken: null });
    expect(isShareTokenValid(off, null)).toBe(false);
    expect(isShareTokenValid(off, "null")).toBe(false);
  });
});
