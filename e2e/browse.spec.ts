import { GAMES } from "./data";
import { expect, test } from "./fixtures";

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
