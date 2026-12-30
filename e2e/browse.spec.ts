import { GAMES } from "./data";
import { expect, signIn, test } from "./fixtures";

test("a visitor searches, filters and opens a game", async ({ page }) => {
  await page.goto("/");
  for (const { name } of GAMES) {
    await expect(page.getByRole("link", { name }).first()).toBeVisible();
  }

  await page.getByRole("textbox", { name: "Search games" }).fill("orchard");
  await expect(page.getByRole("link", { name: "Lantern Harbor" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Copper Orchard" }).first()).toBeVisible();
  await expect(page).toHaveURL(/q=orchard/);
  await page.getByRole("button", { name: "Clear search" }).click();

  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("group", { name: "Players" }).getByRole("button", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: "Show 2 games" }).click();
  await expect(page.getByRole("link", { name: "Lantern Harbor" })).toHaveCount(0);
  await expect(page).toHaveURL(/players=5/);

  // The filter is in the URL, so it survives a reload
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove filter Players: 5" })).toBeVisible();

  await page.getByRole("link", { name: "Signal Peak" }).first().click();
  await expect(page).toHaveURL(/\/game\/900005/);
  await expect(page.getByRole("heading", { name: "Signal Peak" }).first()).toBeVisible();
});

test("on a phone, search and Pick are within reach", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/");
  const bar = page.getByRole("navigation", { name: "Main" });
  await expect(bar.getByRole("link")).toHaveText(["Games", "Plays", "Stats"]);
  await expect(bar.getByRole("button", { name: "More" })).toBeVisible();

  await page.getByRole("button", { name: "Open search" }).click();
  await expect(bar).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Search games" })).toBeFocused();
  await page.keyboard.type("orchard");
  await expect(page.getByRole("link", { name: "Lantern Harbor" })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(bar).toBeVisible();

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: /^Pick from / }).click();
  await expect(page).toHaveURL(/\/pick$/);
});

test("on a phone, lists and filters open from the header, More from the bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Show lists" }).click();
  await page.getByRole("dialog", { name: "Lists" }).getByRole("link", { name: /^All games/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Filters and order" }).click();
  const filters = page.getByRole("dialog", { name: "Filter and sort" });
  await filters.getByRole("combobox", { name: "Sort by" }).selectOption("rating");
  await filters.getByRole("group", { name: "Players" }).getByRole("button", { name: "5", exact: true }).click();
  await filters.getByRole("button", { name: "Show 2 games" }).click();
  await expect(filters).toHaveCount(0);
  await expect(page).toHaveURL(/sort=rating/);
  await expect(page.getByRole("button", { name: "Remove filter Players: 5" })).toBeVisible();

  const more = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" });
  await more.click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  // Its first page lists the sections, and each leads back to it, then out
  await expect(more).toHaveCount(0);
  await page.getByRole("link", { name: "Locations" }).click();
  await expect(page).toHaveURL(/section=locations/);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole("link", { name: "Games" }).click();
  await more.click();
  await page.getByRole("menuitem", { name: "Profile" }).click();
  await expect(page).toHaveURL(/\/profile$/);
});

test("on a phone, any page can search the games", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/stats");
  await page.getByRole("button", { name: "Open search" }).click();
  const found = page.getByRole("region", { name: "Games found" }).getByRole("link");
  await expect(found.first()).toBeVisible();
  await page.getByRole("button", { name: "Close search" }).click();
  await expect(page).toHaveURL(/\/stats$/);
  await page.getByRole("button", { name: "Open search" }).click();
  await found.first().click();
  await expect(page).toHaveURL(/\/game\//);
});

test("on a phone, a visitor finds the way to sign in", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("a menu opened from the keyboard leaves the page where it is", async ({ page }) => {
  await signIn(page);
  const scrollTop = () => page.evaluate(() => Math.round(window.scrollY));

  for (const size of [{ width: 390, height: 500 }, { width: 1280, height: 400 }]) {
    await page.setViewportSize(size);
    await page.goto("/");
    await page.evaluate(() => window.scrollTo(0, 20));
    await page
      .getByRole("button", { name: "More actions" })
      .evaluate((element) => element.focus({ preventScroll: true }));
    expect(await scrollTop()).toBe(20);

    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu").locator(":focus")).toBeVisible();
    expect(await scrollTop()).toBe(20);

    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    expect(await scrollTop()).toBe(20);
  }
});
