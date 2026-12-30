import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./fixtures";

/**
 * Installed on an iPhone or iPad, the app is drawn behind the clock and the
 * battery. In a browser there is nothing there, so no other test would see it.
 */
async function withStatusBar(page: Page, top: number) {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { top, bottom: 34 } });
}

/** What can be read or pressed behind the status bar, and is on top there */
const covered = (page: Page, top: number) =>
  page.evaluate((top) => {
    const found: string[] = [];
    for (const element of document.querySelectorAll("a, button, input, h1, h2, [role=menuitem], [role=status]")) {
      const box = element.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(element);
      const start = element.matches("a, button, input") ? box.top : text.getBoundingClientRect().top;
      if (!box.width || !box.height || box.bottom <= 0 || start >= top) continue;
      const hit = document.elementFromPoint(box.left + box.width / 2, Math.max(start, 0) + 1);
      if (hit && (element.contains(hit) || hit.contains(element)) && getComputedStyle(element).clipPath === "none") {
        found.push(`${element.tagName} ${element.getAttribute("aria-label") ?? element.textContent?.trim()} at ${start}`);
      }
    }
    return found;
  }, top);

test("nothing is under the clock of a phone with the app installed", async ({ page }) => {
  const TOP = 59;
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await withStatusBar(page, TOP);

  for (const path of ["/plays", "/stats", "/profile", "/settings", "/settings?section=players", "/game/900001", "/"]) {
    await page.goto(path);
    await expect(page.locator("[data-slot=page-header]").first(), path).toBeVisible();
    expect(await covered(page, TOP), path).toEqual([]);
  }

  // The header stays clear of it when it sticks
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect(await page.locator("[data-slot=page-header] h1").boundingBox().then((box) => box!.y)).toBeGreaterThan(TOP);

  await page.getByRole("button", { name: /^Filter/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await covered(page, TOP), "filters").toEqual([]);
  // The X is level with the title
  const middle = async (selector: string) => {
    const box = (await page.locator(selector).boundingBox())!;
    return box.y + box.height / 2;
  };
  // Once it has finished opening
  await expect
    .poll(async () => Math.abs((await middle("[data-slot=dialog-close]:has(> svg)")) - (await middle("[data-slot=dialog-title]"))))
    .toBeLessThan(2);
});

test("a menu with no room moves down to the clock, not under it", async ({ page }) => {
  const TOP = 59;
  await page.setViewportSize({ width: 390, height: 320 });
  await signIn(page);
  await withStatusBar(page, TOP);
  await page.goto("/game/900001");
  await page.locator("[data-slot=page-header] [data-slot=dropdown-menu-trigger]").last().click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect.poll(async () => (await menu.boundingBox())!.y).toBeGreaterThanOrEqual(TOP);
});

test("the offline line is under the clock, and the header right under it", async ({ page, context }) => {
  const TOP = 59;
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await withStatusBar(page, TOP);
  await page.goto("/plays");
  await expect(page.locator("[data-slot=page-header] h1")).toBeVisible();
  const without = (await page.locator("[data-slot=page-header] h1").boundingBox())!.y - TOP;

  await context.setOffline(true);
  const line = page.locator("[data-slot=connection-line]");
  await expect(line).toBeVisible();
  expect(await covered(page, TOP)).toEqual([]);
  const box = (await line.boundingBox())!;
  const title = (await page.locator("[data-slot=page-header] h1").boundingBox())!;
  expect(title.y - (box.y + box.height)).toBeCloseTo(without, 0);
  await context.setOffline(false);
});

test("the sidebar of an installed iPad starts under the clock", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await signIn(page);
  await withStatusBar(page, 24);
  for (const path of ["/", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("[data-slot=sidebar-inner]")).toBeVisible();
    expect(await covered(page, 24), path).toEqual([]);
  }
});
