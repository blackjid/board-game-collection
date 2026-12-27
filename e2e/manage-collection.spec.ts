import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./fixtures";

const MANAGER = { email: "manager@example.test", password: "e2e-manager-password", name: "Kim Example" };
const NEW_GAME = { id: "900099", name: "Paper Lighthouse", yearPublished: 2024 };

/** From the "..." in the game page's header */
async function collectionAction(page: Page, name: string) {
  await page.getByRole("button", { name: "Collection actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

test("a collection manager adds, retires and removes games", async ({ page, newPlayer }) => {
  // An admin gives someone the role
  await signIn(page);
  await page.goto("/settings?section=users");
  await page.getByRole("button", { name: "Add User" }).click();
  await page.getByLabel("Email").fill(MANAGER.email);
  await page.getByLabel("Name (optional)").fill(MANAGER.name);
  await page.getByLabel("Password").fill(MANAGER.password);
  await page.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: "Collection manager" }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText(MANAGER.name)).toBeVisible();

  const kim = await newPlayer();
  // BoardGameGeek's answer
  await kim.route("**/api/bgg/search?*", (route) =>
    route.fulfill({
      json: {
        results: [{ ...NEW_GAME, thumbnail: null, isInMainCollection: false, isExpansion: false }],
      },
    })
  );
  const login = await kim.request.post("/api/auth/login", { data: MANAGER });
  expect(login.ok()).toBe(true);

  // Settings stay closed
  await kim.goto("/settings");
  await expect(kim.getByText("You need an admin account to open that page.")).toBeVisible();

  // Added: on the home page at once, before it has details
  await kim.getByRole("button", { name: "Add Games" }).click();
  await kim.getByPlaceholder("Search BoardGameGeek...").fill("paper");
  await kim.getByPlaceholder("Search BoardGameGeek...").press("Enter");
  await kim.getByText(NEW_GAME.name).click();
  await kim.getByRole("button", { name: "Add 1 Game" }).click();
  await expect(kim.getByRole("dialog")).toHaveCount(0);
  const card = kim.getByRole("link", { name: new RegExp(NEW_GAME.name) });
  await expect(card).toBeVisible();

  // Sold, then bought again
  await card.click();
  await collectionAction(kim, "Remove from Collection");
  await kim.getByRole("button", { name: /No longer own it/ }).click();
  await expect(kim.getByText("Previously owned", { exact: true })).toBeVisible();
  await collectionAction(kim, "I Own This Again");
  await expect(kim.getByText("Previously owned", { exact: true })).toHaveCount(0);

  // A mistake after all
  await collectionAction(kim, "Remove from Collection");
  await kim.getByRole("button", { name: /Added by mistake/ }).click();
  await expect(kim.getByText("Not in your collection")).toBeVisible();
  await kim.goto("/");
  await expect(kim.getByText("Lantern Harbor").first()).toBeVisible();
  await expect(kim.getByText(NEW_GAME.name)).toHaveCount(0);
});

test("an admin imports chosen games from BoardGameGeek", async ({ page }) => {
  const game = (id: string, name: string) => ({ id, name, yearPublished: 2023, isExpansion: false });
  // BoardGameGeek's list, already compared with the collection
  await page.route("**/api/collection/import", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          json: {
            missing: [game("900201", "Copper Orchard"), game("900202", "Velvet Comet")],
            previouslyOwned: [],
            here: 3,
            complete: true,
          },
        })
      : route.continue()
  );
  await signIn(page);
  await expect(page.getByRole("button", { name: /sync/i })).toHaveCount(0);

  await page.goto("/settings?section=boardgamegeek");
  await page.getByLabel("BoardGameGeek username").fill("someone");
  await page.getByRole("button", { name: "Find Missing Games" }).click();
  await page.getByRole("checkbox", { name: /Velvet Comet/ }).click();
  await page.getByRole("button", { name: "Add 1 game" }).click();
  await expect(page.getByText("Copper Orchard")).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByText("Copper Orchard").first()).toBeVisible();
  await expect(page.getByText("Velvet Comet")).toHaveCount(0);
});
