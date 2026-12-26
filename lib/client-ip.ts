import { isIP } from "node:net";

let warned = false;

function trustedHops(): number {
  const value = process.env.TRUST_PROXY?.trim() ?? "";
  if (/^\d*$/.test(value)) return Number(value);
  if (!warned) {
    warned = true;
    console.warn(
      `[Auth] Ignoring TRUST_PROXY="${value}": use the number of proxies (e.g. 1). Login attempts are not limited per IP.`
    );
  }
  return 0;
}

/**
 * Client address from X-Forwarded-For, or null when it cannot be trusted.
 *
 * TRUST_PROXY = number of reverse proxies in front of the app (default 0: the
 * header is client-controlled, ignore it). Each proxy appends the address it
 * saw, so the client is the Nth entry from the right; anything further left is
 * whatever the client sent.
 */
export function getClientIp(headers: Headers): string | null {
  const hops = trustedHops();
  if (hops < 1) return null;

  const chain = (headers.get("x-forwarded-for") ?? "").split(",");
  const address = chain[chain.length - hops]?.trim().toLowerCase() ?? "";

  if (isIP(address) === 4) return address;
  if (isIP(address) !== 6) return null;
  if (address.startsWith("::ffff:") && isIP(address.slice(7)) === 4) {
    return address.slice(7);
  }
  // One host usually owns a whole /64
  const [head, tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros = Array(Math.max(0, 8 - left.length - right.length)).fill("0");
  const prefix = [...left, ...zeros, ...right].slice(0, 4);
  return `${prefix.map((group) => parseInt(group, 16).toString(16)).join(":")}::/64`;
}
