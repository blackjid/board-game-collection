import { describe, expect, it } from "vitest";
import { canManageCollection, canShareCollection, isRole } from "./roles";

describe("roles", () => {
  it.each([
    ["admin", true, true],
    ["manager", true, false],
    ["user", false, false],
  ])("%s: edits %s, shares the primary collection %s", (role, edits, sharesPrimary) => {
    expect(canManageCollection({ role })).toBe(edits);
    expect(canShareCollection({ role }, { isPrimary: false })).toBe(edits);
    expect(canShareCollection({ role }, { isPrimary: true })).toBe(sharesPrimary);
  });

  it("knows only its own names", () => {
    expect(isRole("manager")).toBe(true);
    expect(isRole("toString")).toBe(false);
    expect(canManageCollection(null)).toBe(false);
  });
});
