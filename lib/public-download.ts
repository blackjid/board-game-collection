/**
 * Opens a link someone typed, for a server that also sits in a home network: only
 * https, and only addresses of the public internet. Checked for the address that
 * is really connected to, and again for each redirect.
 */
import { lookup } from "node:dns";
import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { HttpError } from "./http-error";

const MAX_REDIRECTS = 5;

const privateV4 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) {
  privateV4.addSubnet(address, prefix);
}
// All of the public IPv6 internet, but for the parts that lead to an IPv4 address or are for examples
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const otherV6 = new BlockList();
otherV6.addSubnet("2001::", 23, "ipv6");
otherV6.addSubnet("2001:db8::", 32, "ipv6");
otherV6.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return !privateV4.check(address);
  return version === 6 && globalV6.check(address, "ipv6") && !otherV6.check(address, "ipv6");
}

const refused = () => new HttpError("This link does not lead to a public website.", 400);

const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (!addresses.length || !addresses.every(({ address }) => isPublicAddress(address))) {
      return callback(refused(), "", 0);
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

/** The link as typed, or a 400 that says what is wrong with it */
export function parseLink(value: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(value.trim(), base);
  } catch {
    throw new HttpError("This is not a link. It begins with https://", 400);
  }
  if (url.protocol !== "https:") throw new HttpError("The link must begin with https://", 400);
  if (url.username || url.password || url.port) throw refused();
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // An address is connected to without a lookup
  if (isIP(host) && !isPublicAddress(host)) throw refused();
  url.hash = "";
  return url;
}

function get(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    request(
      url,
      {
        lookup: publicLookup,
        // A connection of its own: a kept one was not checked by this lookup
        agent: false,
        signal,
        headers: { Accept: "application/pdf,*/*;q=0.5", "User-Agent": "Mozilla/5.0 (compatible; RulebookReader/1.0)" },
      },
      resolve
    )
      .on("error", reject)
      .end();
  });
}

/** The answer to a link after its redirects, not read yet */
export async function openLink(link: URL, signal: AbortSignal): Promise<{ body: IncomingMessage; url: URL }> {
  let url = link;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    let body: IncomingMessage;
    try {
      body = await get(url, signal);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError("That website does not answer. Check the link.", 502);
    }
    const status = body.statusCode ?? 0;
    if (status === 200) return { body, url };
    body.destroy();
    if (status >= 300 && status < 400 && body.headers.location) {
      url = parseLink(body.headers.location, url);
      continue;
    }
    if (status === 404 || status === 410) throw new HttpError("There is nothing at that link.", 422);
    throw new HttpError("That website does not hand the file to an app. Download it yourself, then choose the PDF.", 422);
  }
  throw new HttpError("That link leads nowhere.", 422);
}
