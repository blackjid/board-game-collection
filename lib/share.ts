/** Keep a share-token visitor's token on in-app links */
export function withShareToken(href: string, token: string | null | undefined): string {
  return token ? `${href}?token=${encodeURIComponent(token)}` : href;
}
