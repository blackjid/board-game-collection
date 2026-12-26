import type { BggClient } from "./types";
import { XmlApi2Client } from "./xmlapi2-client";

// ============================================================================
// Client Factory
// ============================================================================

// One per process, so every Next.js bundle and server.ts share one rate limiter
const globalForBgg = globalThis as unknown as { bggClient?: BggClient };

/**
 * Get the BGG client instance.
 *
 * Uses the official XML API v2 client with BGG_TOKEN authentication.
 * Throws an error if BGG_TOKEN is not configured.
 *
 * The client instance is cached for reuse.
 */
export function getBggClient(): BggClient {
  if (globalForBgg.bggClient) {
    return globalForBgg.bggClient;
  }

  const token = process.env.BGG_TOKEN;

  if (!token) {
    throw new Error(
      "BGG_TOKEN environment variable is required. " +
        "Register an application at BoardGameGeek to get a token."
    );
  }

  console.log("[BGG] Using XML API v2 client");
  globalForBgg.bggClient = new XmlApi2Client(token);

  return globalForBgg.bggClient;
}

/**
 * Reset the cached client (useful for testing or when config changes)
 */
export function resetBggClient(): void {
  globalForBgg.bggClient = undefined;
}

/**
 * Check if BGG_TOKEN is configured
 */
export function isBggConfigured(): boolean {
  return !!process.env.BGG_TOKEN;
}
