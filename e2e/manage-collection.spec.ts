import { expect, signIn, test } from "./fixtures";

const MANAGER = { email: "manager@example.test", password: "e2e-manager-password", name: "Kim Example" };
const NEW_GAME = { id: "900099", name: "Paper Lighthouse", yearPublished: 2024 };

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
  await expect(kim.getByRole("button", { name: "Sync" })).toHaveCount(0);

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
  await kim.getByRole("button", { name: "Remove from Collection" }).click();
  await kim.getByRole("button", { name: /No longer own it/ }).click();
  await expect(kim.getByText("Previously owned", { exact: true })).toBeVisible();
  await kim.getByRole("button", { name: "I own this again" }).click();

  // A mistake after all
  await kim.getByRole("button", { name: "Remove from Collection" }).click();
  await kim.getByRole("button", { name: /Added by mistake/ }).click();
  await expect(kim.getByText("Not in your collection")).toBeVisible();
  await kim.goto("/");
  await expect(kim.getByText("Lantern Harbor").first()).toBeVisible();
  await expect(kim.getByText(NEW_GAME.name)).toHaveCount(0);
});
