import { readFileSync, readdirSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { getRatingColor } from "@/lib/utils";

// WCAG contrast of the real theme variables: 4.5:1 for text, 3:1 for large text and UI parts

const css = readFileSync("app/globals.css", "utf8");

function variables(selector: string) {
  const block = css.match(new RegExp(`^ *${selector} \\{([^}]*)\\}`, "gm"))!.join("");
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map(([, name, hex]) => [name, hex])
  );
}

type RGB = number[];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (top: RGB, bottom: RGB, alpha: number) => top.map((c, i) => c * alpha + bottom[i] * (1 - alpha));
const luminance = (color: RGB) => {
  const [r, g, b] = color.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGB, b: RGB) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

const themes = { light: variables(":root"), dark: variables("\\.dark") };

describe.each(Object.entries(themes))("%s theme", (theme, vars) => {
  const color = (name: string) => rgb(vars[name]);
  const surfaces = ["background", "card", "popover"];

  it.each([
    ["foreground", [...surfaces, "muted", "accent"]],
    ["muted-foreground", [...surfaces, "muted", "accent", "sidebar"]],
    ["card-foreground", ["card"]],
    ["popover-foreground", ["popover"]],
    ["secondary-foreground", ["secondary"]],
    ["accent-foreground", ["accent"]],
    ["sidebar-foreground", ["sidebar"]],
    ["sidebar-accent-foreground", ["sidebar-accent"]],
    ["sidebar-primary-foreground", ["sidebar-primary"]],
    ["primary-foreground", ["primary"]],
    ["primary", [...surfaces, "muted"]],
    ["destructive", [...surfaces, "accent"]],
    ["success", [...surfaces, "muted"]],
    ["warning", [...surfaces, "muted"]],
    ["info", [...surfaces, "muted"]],
    ...[1, 2, 3, 4, 5].map((level): [string, string[]] => [`rating-${level}`, ["background", "card", "muted"]]),
  ])("%s text is readable", (text, on) => {
    for (const surface of on) {
      expect(contrast(color(text), color(surface)), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  // Badges, notices and pills: [text, tint colour, tint strength]
  it.each([
    ["success", "success", 0.1],
    ["info", "info", 0.1],
    ["destructive", "destructive", 0.1],
    ["success", "#10b981", 0.1],
    ["warning", "#f59e0b", 0.1],
    ["destructive", "#ef4444", 0.1],
    ["warning", "primary", 0.2],
    ["primary-foreground", "primary-hover", 1],
    // PlayerTag: its chip in the light theme, and the best box on it
    ["foreground", "foreground", 0.05],
    ["foreground", "foreground", 0.2],
  ] as const)("%s is readable on a %s tint (%s)", (text, tint, alpha) => {
    const top =
      tint === "primary-hover"
        ? mix(color("foreground"), color("primary"), 0.1)
        : rgb(tint.startsWith("#") ? tint : vars[tint]);
    for (const surface of ["background", "card"]) {
      expect(contrast(color(text), mix(top, color(surface), alpha)), surface).toBeGreaterThanOrEqual(4.5);
    }
  });

  // The game page's blurred cover, at its strongest behind the header: the image's
  // opacity under a 25% wash of the background, over the worst possible cover
  it("keeps text readable over the game page backdrop", () => {
    const [cover, opacity] = theme === "dark" ? ["#ffffff", 0.3] : ["#000000", 0.2];
    const behind = mix(rgb(cover as string), color("background"), (opacity as number) * 0.75);
    expect(contrast(mix(color("foreground"), behind, 0.8), behind)).toBeGreaterThanOrEqual(4.5);
  });

  // Further down, where ratings and muted text start (65% of its height), the
  // cover shows far less
  it("keeps ratings and muted text readable where they sit on the backdrop", () => {
    const [cover, opacity] = theme === "dark" ? ["#ffffff", 0.3] : ["#000000", 0.2];
    const behind = mix(rgb(cover as string), color("background"), (opacity as number) * 0.75 * 0.35);
    for (const text of ["muted-foreground", ...[1, 2, 3, 4, 5].map((level) => `rating-${level}`)]) {
      expect(contrast(color(text), behind), text).toBeGreaterThanOrEqual(4.5);
    }
  });

  // What has to be seen to use a control: focus rings, field borders, filled buttons
  it.each(["ring", "sidebar-ring", "input", "primary"])("%s stands out", (part) => {
    for (const surface of [...surfaces, "sidebar"]) {
      expect(contrast(color(part), color(surface)), surface).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps placeholders readable in filled fields", () => {
    // Fields are tinted with 30% of --input in the dark theme
    const field = theme === "dark" ? mix(color("input"), color("card"), 0.3) : color("card");
    expect(contrast(color("muted-foreground"), field)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("fixed colours", () => {
  it("rating badges take dark text at every rating", () => {
    for (let rating = 1; rating <= 10; rating += 0.1) {
      const badge = getRatingColor(rating).match(/\d+/g)!.map(Number);
      expect(contrast(rgb("#0c0a09"), badge), `rating ${rating}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  // Pale palette shades vanish on the light theme: themed screens use success, warning, info
  it("uses no pale text colours outside the always-dark screens", () => {
    const alwaysDark = /picker|SessionLobby|SessionResults|pick\/(join|session)/;
    const pale = /(?<![\w:-])text-(emerald|amber|blue|red|green|yellow|purple)-(200|300|400|500)\b/;
    const offenders = ["app", "components"]
      .flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f}`))
      .filter((f) => f.endsWith(".tsx") && !alwaysDark.test(f) && !f.includes(".test."))
      .filter((f) => pale.test(readFileSync(f, "utf8")));

    expect(offenders).toEqual([]);
  });
});
