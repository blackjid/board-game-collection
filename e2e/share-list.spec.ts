import { expect, signIn, test } from "./fixtures";

// jsdom moves no radio with the arrow keys, so only a browser can show this
test("arrow keys in the share dialog save nothing", async ({ page }) => {
  await signIn(page);
  const created = await page.request.post("/api/collections", { data: { name: "Arrow keys" } });
  const { collection } = await created.json();
  const writes: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && writes.push(`${r.method()} ${r.url()}`));

  await page.goto(`/lists/${collection.slug}`);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Share list" }).click();
  await expect(page.getByRole("radio", { name: "Private" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: "Public" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: "More actions" })).toBeFocused();
  expect(writes).toEqual([]);

  await page.request.delete(`/api/collections/${collection.id}`);
});
