// End-to-end smoke tests against the production build, on a throwaway database.
// `npm run test:e2e` builds first; vitest never runs these (*.spec.ts).
import { defineConfig, devices } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PORT = process.env.E2E_PORT || "3424";
const CI = !!process.env.CI;

// The config is loaded again in every worker: only the first one makes the folder
if (!process.env.E2E_DB_DIR) {
  const dir = mkdtempSync(path.join(tmpdir(), "bgg-e2e-"));
  process.env.E2E_DB_DIR = dir;
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
}

export default defineConfig({
  testDir: "e2e",
  // One server and one database for all of them
  workers: 1,
  forbidOnly: CI,
  reporter: CI ? [["list"], ["github"]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
    // CI installs Playwright's Chromium; locally the installed Chrome will do
    channel: CI ? undefined : "chrome",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "tsx e2e/seed.ts && tsx server.ts",
    url: `http://localhost:${PORT}/api/ready`,
    reuseExistingServer: false,
    timeout: 60_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    stdout: "ignore",
    stderr: "pipe",
    env: {
      NODE_ENV: "production",
      PORT,
      DATABASE_URL: `file:${path.join(process.env.E2E_DB_DIR, "e2e.db")}`,
      // Nothing may reach BoardGameGeek
      DISABLE_SCHEDULER: "1",
      BGG_TOKEN: "",
      // Nor cost anything
      OPENAI_API_KEY: "",
    },
  },
});
