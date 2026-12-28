import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./fixtures";

/** What the service worker (public/sw.js) keeps on the device */
const savedPages = (page: Page) =>
  page.evaluate(async () => {
    const cache = await caches.open("pages-v1");
    return (await cache.keys()).map((request) => new URL(request.url).pathname);
  });

test("pages seen before open without a connection", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/");
  // Saved without being opened
  await expect.poll(() => savedPages(page)).toEqual(expect.arrayContaining(["/", "/plays", "/pick", "/api/pick"]));

  await page.getByRole("link", { name: "Signal Peak" }).first().click();
  await expect(page).toHaveURL(/\/game\/900005/);
  await expect.poll(() => savedPages(page)).toContain("/game/900005");

  await context.setOffline(true);
  await page.goto("/");
  await expect(page.getByText("Offline · saved")).toBeVisible();

  // From page to page, as in the app
  // Offline this is a full page load. The home page has that name in a heading
  // too: going on before the load ends would abort one of the two
  const loaded = page.waitForEvent("load");
  await page.getByRole("link", { name: "Signal Peak" }).first().click();
  await loaded;
  await expect(page.getByRole("heading", { name: "Signal Peak", level: 1 })).toBeVisible();
  await page.goto("/pick");
  await expect(page.getByText("Choose from 5 games")).toBeVisible();

  await page.goto("/plays?view=timeline");
  await expect(page).toHaveTitle(/^Plays/);

  await page.goto("/game/900001");
  await expect(page.getByText("This page is not saved on this device.")).toBeVisible();

  await context.setOffline(false);
  await page.goto("/");
  await expect(page.getByText("Offline")).toHaveCount(0);
});

test("signing out erases the saved pages", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect.poll(() => savedPages(page)).toContain("/plays");

  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  expect(await savedPages(page)).toEqual([]);
});

test("a page opened with a share token is not saved", async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => savedPages(page)).toContain("/api/pick");
  await page.goto("/game/900005?token=anything");
  expect(await savedPages(page)).not.toContain("/game/900005");
});
