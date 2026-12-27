import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN } from "./data";

/** Abort, and remember, every request that would leave this machine */
async function keepLocal(context: BrowserContext, outside: string[]) {
  await context.route(
    (url) => url.hostname !== "localhost",
    (route) => {
      outside.push(route.request().url());
      return route.abort();
    }
  );
}

export const test = base.extend<{ newPlayer: () => Promise<Page> }>({
  context: async ({ context }, provide) => {
    const outside: string[] = [];
    await keepLocal(context, outside);
    await provide(context);
    expect(outside, "requests to other hosts").toEqual([]);
  },
  /** A second person: own cookies and storage */
  newPlayer: async ({ browser }, provide) => {
    const outside: string[] = [];
    const contexts: BrowserContext[] = [];
    await provide(async () => {
      const context = await browser.newContext();
      contexts.push(context);
      await keepLocal(context, outside);
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(outside, "requests to other hosts").toEqual([]);
  },
});

/** Sign the page's browser in without the form (login.spec.ts tests that) */
export async function signIn(page: Page) {
  const response = await page.request.post("/api/auth/login", {
    data: { email: ADMIN.email, password: ADMIN.password },
  });
  expect(response.ok()).toBe(true);
}

export { expect };
