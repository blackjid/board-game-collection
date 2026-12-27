/** The browser says another site started this request (a link, a form, an image) */
export function isCrossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site === "cross-site" || site === "same-site";
}

/** Only our own pages. For requests that are expensive or hand out secrets. */
export function isSameOrigin(request: Request): boolean {
  const { headers } = request;
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin";

  // Plain-http origins other than localhost get no Sec-Fetch-*, only Origin
  const origin = headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  return host === headers.get("host") || host === headers.get("x-forwarded-host");
}
