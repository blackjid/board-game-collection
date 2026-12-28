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

test("a play logged without a connection is sent once it is back", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/game/900002");
  await expect.poll(() => savedPages(page)).toEqual(expect.arrayContaining(["/plays", "/api/plays/defaults", "/api/players", "/api/locations"]));
  const name = (await page.getByRole("heading", { level: 1 }).textContent())!;

  await context.setOffline(true);
  await page.getByRole("button", { name: "Log a play" }).click();
  const dialog = page.getByRole("dialog", { name: `Log Play - ${name}` });
  await dialog.getByRole("combobox").filter({ hasText: "Player 1 name" }).click();
  await page.getByPlaceholder("Search players...").fill("Offline Olga");
  await page.getByRole("option", { name: 'Create "Offline Olga" as tracked player' }).click();
  await dialog.getByRole("button", { name: "Log Play" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Play saved on this device")).toBeVisible();

  await expect(page.getByText("Waiting to be sent", { exact: true })).toBeVisible();

  // It is still there when the page is opened again, and can be changed
  await page.goto("/plays");
  const waiting = page.getByRole("region", { name: "Waiting to be sent" });
  await expect(waiting).toContainText(name);
  await waiting.getByRole("button", { name: `Edit play of ${name}` }).click();
  await page.getByLabel("Notes (optional)").fill("Played on the pier");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await context.setOffline(false);
  await expect(waiting).toBeHidden();
  await expect(page.getByText("Played on the pier")).toHaveCount(1);
  const { plays } = await (await page.request.get("/api/plays?gameId=900002")).json();
  expect(plays.map((play: { notes: string }) => play.notes)).toEqual(["Played on the pier"]);
});

test("the whole collection opens offline once it is kept on the device", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/profile");
  const keep = page.getByRole("switch", { name: "Keep the collection on this device" });
  await keep.click();
  await expect(page.getByText(/^\d+ games, \d+ MB\. Updated /)).toBeVisible();

  // Never opened
  await context.setOffline(true);
  await page.goto("/game/900001");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Offline · saved")).toBeVisible();
  await page.goto("/stats");
  await expect(page).toHaveTitle(/^Statistics/);

  await context.setOffline(false);
  await page.goto("/profile");
  await expect(keep).toBeChecked();
  await keep.click();
  await expect.poll(() => savedPages(page)).not.toContain("/game/900001");
  await expect(page.getByText(/Updated /)).toHaveCount(0);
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
