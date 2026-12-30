import { afterEach, describe, expect, it } from "vitest";
import { edgeGap } from "@/components/ui/phone-menu";

describe("edgeGap", () => {
  afterEach(() => document.documentElement.removeAttribute("style"));

  it("is nothing in a browser window", () => {
    expect(edgeGap()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it("keeps menus clear of the clock where the app is installed", () => {
    document.documentElement.style.setProperty("--safe-top", "59px");
    expect(edgeGap()).toEqual({ top: 59, right: 0, bottom: 0, left: 0 });
  });
});
