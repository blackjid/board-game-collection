import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const WINNER = "Copper Orchard";
// The seeded games that two people can play
const DECK_SIZE = 3;

/** Like the winner and nothing else; each player has their own card order */
async function swipeDeck(page: Page) {
  const card = page.getByText(/^Now showing /);
  for (let i = 0; i < DECK_SIZE; i++) {
    const showing = await card.textContent();
    const vote = showing!.includes(WINNER) ? "Maybe" : "Nope";
    // The page ignores a vote this soon after the last one, as a double tap
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: vote, exact: true }).click();
    // The last vote replaces the deck with the waiting or results screen
    if (i < DECK_SIZE - 1) await expect(card).not.toHaveText(showing!);
  }
}

test("two players pick a game together", async ({ page: host, newPlayer }) => {
  await host.goto("/pick");
  await host.getByRole("button", { name: "Everyone picks on their phone" }).click();
  await host.getByRole("textbox", { name: "Your name" }).fill("Ada");
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByRole("button", { name: "2", exact: true }).click();
  for (const answer of ["Any age", "Any duration", "Any weight", "Surprise Me!"]) {
    await host.getByRole("button", { name: answer }).click();
  }
  await host.getByRole("button", { name: /Base games only/ }).click();

  await expect(host).toHaveURL(/\/pick\/session\/\w{6}$/);
  const code = host.url().split("/").pop()!;
  await expect(host.getByText(`${DECK_SIZE} games to pick from`)).toBeVisible();

  const guest = await newPlayer();
  await guest.goto("/pick/join");
  await guest.getByLabel("Session Code").fill(code);
  await guest.getByLabel("Your Name").fill("Grace");
  await guest.getByRole("button", { name: "Join Session" }).click();
  await expect(guest.getByText("Waiting for the host to start")).toBeVisible();

  // Both updates below arrive over the socket
  await expect(host.getByText("Players (2)")).toBeVisible();
  await host.getByRole("button", { name: "Start Picking" }).click();

  await swipeDeck(guest);
  await expect(guest.getByText("Waiting for other players to finish")).toBeVisible();
  await swipeDeck(host);

  for (const page of [host, guest]) {
    await expect(page.getByRole("heading", { name: "Perfect Match!" })).toBeVisible();
    await expect(page.getByRole("heading", { name: WINNER })).toBeVisible();
  }
});
