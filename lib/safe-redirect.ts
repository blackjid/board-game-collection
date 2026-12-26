/**
 * Same-origin path to go to after login, or "/". Parsed the way the browser
 * does: it drops tabs and newlines, so "/\t/evil.com" means "//evil.com".
 */
export function getSafeRedirect(target: string | null): string {
  if (!target?.startsWith("/")) return "/";
  const base = "http://app.invalid";
  try {
    const url = new URL(target, base);
    const path = url.pathname + url.search + url.hash;
    // "/.//evil.com" stays on this origin but normalizes to "//evil.com"
    return url.origin === base && !path.startsWith("//") ? path : "/";
  } catch {
    return "/";
  }
}
