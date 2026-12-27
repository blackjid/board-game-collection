import { ADMIN } from "./data";
import { expect, test } from "./fixtures";

test("an admin signs in and reaches the settings", async ({ page }) => {
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login\?redirect=%2Fsettings/);

  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page.getByText(/invalid/i)).toBeVisible();

  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/settings/);

  // The session cookie survives a full page load
  await page.goto("/");
  await expect(page.getByText(ADMIN.name)).toBeVisible();
});
