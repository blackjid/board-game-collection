let warned = false;

/** The value without trailing slashes, or "" unless it is an http(s) URL */
function httpUrl(value: string | undefined): string {
  const url = value?.trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url) && URL.canParse(url)) return url.replace(/\/+$/, "");
  if (!warned) {
    console.warn("Ignoring BASE_URL: it must be a full http:// or https:// URL.");
    warned = true;
  }
  return "";
}

/**
 * Public URL of this server for links and QR codes, or "" when not configured.
 * Server only, read at request time.
 */
export function getBaseUrl(): string {
  // Not process.env.NAME: Next.js replaces NEXT_PUBLIC_* with its build-time value
  const env = process.env;
  // NEXT_PUBLIC_BASE_URL is the old name, still accepted
  return httpUrl(env.BASE_URL) || httpUrl(env["NEXT_PUBLIC_BASE_URL"]);
}
