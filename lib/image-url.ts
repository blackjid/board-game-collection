import nextConfig from "@/next.config";

const patterns = nextConfig.images?.remotePatterns ?? [];

/** An image URL on a host next/image is allowed to load (next.config.ts) */
export function isAllowedImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2000 || !URL.canParse(value)) return false;
  const url = new URL(value);
  return patterns.some(
    (p) => url.protocol === `${"protocol" in p ? p.protocol : "https"}:` && url.hostname === p.hostname
  );
}
