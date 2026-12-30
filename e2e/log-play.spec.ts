import { expect, signIn, test } from "./fixtures";

test("a signed-in user logs a play and finds it again", async ({ page }) => {
  await signIn(page);
  await page.goto("/game/900001");
  await page.getByRole("button", { name: "Log a play" }).click();

  const dialog = page.getByRole("dialog", { name: "Log play - Lantern Harbor" });
  await dialog.getByRole("combobox").filter({ hasText: "Player 1 name" }).click();
  await page.getByPlaceholder("Search players...").fill("Nora");
  await page.getByRole("option", { name: 'Create "Nora" as tracked player' }).click();
  await dialog.getByRole("button", { name: "Nora won" }).click();
  await dialog.getByLabel("Notes (optional)").fill("Decided on the last turn");
  await dialog.getByRole("button", { name: "Log play" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/plays");
  await expect(page.getByRole("link", { name: "Lantern Harbor" }).first()).toBeVisible();
  await expect(page.getByText("Nora").first()).toBeVisible();
  await expect(page.getByText("Decided on the last turn")).toBeVisible();
});

test("on a phone, people are added with a tap and the scores name the winner", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/game/900001");
  await page.getByRole("button", { name: "Log a play" }).click();

  const dialog = page.getByRole("dialog", { name: "Log a play" });
  for (const name of ["Olga", "Piet"]) {
    await dialog.getByRole("combobox", { name: "Add player" }).click();
    await page.getByPlaceholder("Search players...").fill(name);
    await page.getByRole("option", { name: `Create "${name}" as tracked player` }).click();
    await expect(dialog.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  await dialog.getByLabel("Score of Olga").fill("41");
  await dialog.getByLabel("Score of Piet").fill("38");
  await expect(dialog.getByText("2 players, Olga won")).toBeVisible();
  await dialog.getByRole("button", { name: "Log play" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Olga").first()).toBeVisible();
});
