import { expect, signIn, test } from "./fixtures";

test("a signed-in user logs a play and finds it again", async ({ page }) => {
  await signIn(page);
  await page.goto("/game/900001");
  await page.getByRole("button", { name: "Log a play" }).click();

  const dialog = page.getByRole("dialog", { name: "Log Play - Lantern Harbor" });
  await dialog.getByRole("combobox").filter({ hasText: "Player 1 name" }).click();
  await page.getByPlaceholder("Search players...").fill("Nora");
  await page.getByRole("option", { name: 'Create "Nora" as tracked player' }).click();
  await dialog.getByRole("button", { name: "Nora won" }).click();
  await dialog.getByLabel("Notes (optional)").fill("Decided on the last turn");
  await dialog.getByRole("button", { name: "Log Play" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/plays");
  await expect(page.getByRole("link", { name: "Lantern Harbor" }).first()).toBeVisible();
  await expect(page.getByText("Nora").first()).toBeVisible();
  await expect(page.getByText("Decided on the last turn")).toBeVisible();
});
