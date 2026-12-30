import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = ["app", "components"].flatMap((dir) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"))
    .map((name) => join(dir, name))
);

describe("dialogs that take a phone's whole screen", () => {
  it("say which part of them scrolls", () => {
    const without = files.filter((file) =>
      readFileSync(file, "utf8")
        .split("<DialogContent")
        .slice(1)
        .map((rest) => rest.split("</DialogContent>")[0])
        // The play form is put together above its dialog
        .some((dialog) => /^[^>]*\bfullOnPhone\b/.test(dialog) && !/<DialogBody|\{phone \? phoneForm/.test(dialog))
    );
    // Its lists of games scroll on their own
    expect(without).toEqual([join("components", "GameSelectorDialog.tsx")]);
  });
});
