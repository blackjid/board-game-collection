// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";

async function headersFor(env: "production" | "development") {
  vi.stubEnv("NODE_ENV", env);
  vi.resetModules();
  const { default: config } = await import("./next.config");
  const [rule] = await config.headers!();
  expect(rule.source).toBe("/:path*");
  expect(config.poweredByHeader).toBe(false);
  return Object.fromEntries(rule.headers.map((h) => [h.key, h.value]));
}

describe("security headers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("should send them all in production", async () => {
    const headers = await headersFor("production");

    expect(headers).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "Content-Security-Policy": "frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
      "Strict-Transport-Security": "max-age=2592000",
    });
    expect(headers["Permissions-Policy"]).toContain("geolocation=(self)");
    expect(headers["Content-Security-Policy-Report-Only"]).not.toContain("unsafe-eval");
  });

  it("should not send HSTS in development", async () => {
    expect(await headersFor("development")).not.toHaveProperty("Strict-Transport-Security");
  });
});
