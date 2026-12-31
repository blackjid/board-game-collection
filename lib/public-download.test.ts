// @vitest-environment node
import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const net = vi.hoisted(() => ({ request: vi.fn(), lookup: vi.fn() }));
vi.mock("node:https", async (original) => ({ ...(await original<object>()), request: net.request }));
vi.mock("node:dns", async (original) => ({ ...(await original<object>()), lookup: net.lookup }));

import { isPublicAddress, openLink, parseLink } from "./public-download";

/** Answers as told, after the lookup that a real request makes */
function answers(...list: { status: number; location?: string }[]) {
  net.request.mockImplementation((url: URL, options: { lookup: (...args: unknown[]) => void }, done: (answer: unknown) => void) => {
    const sent = new EventEmitter() as EventEmitter & { end: () => void };
    sent.end = () =>
      options.lookup(url.hostname, { all: true }, (error: Error | null) => {
        if (error) return sent.emit("error", error);
        const { status, location } = list.shift()!;
        done({ statusCode: status, headers: { location }, destroy: vi.fn() });
      });
    return sent;
  });
}
const resolvesTo = (hosts: Record<string, string>) =>
  net.lookup.mockImplementation((host: string, _: unknown, done: (...args: unknown[]) => void) =>
    done(null, [{ address: hosts[host] ?? "93.184.215.14", family: 4 }])
  );
const open = (url: string) => openLink(parseLink(url), new AbortController().signal);

beforeEach(() => {
  vi.clearAllMocks();
  resolvesTo({});
});

describe("isPublicAddress", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "::ffff:8.8.8.8", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1", "nonsense"])(
    "refuses %s", (address) => expect(isPublicAddress(address)).toBe(false));
  it.each(["8.8.8.8", "93.184.215.14", "2606:4700::1111", "2a00:1450::1"])(
    "allows %s", (address) => expect(isPublicAddress(address)).toBe(true));
});

describe("parseLink", () => {
  it.each(["hello", "", "http://a.example/x.pdf", "file:///etc/passwd", "https://a:b@a.example/", "https://a.example:8443/", "https://192.168.1.1/", "https://[::1]/", "https://2130706433/", "https://0x7f.1/"])(
    "refuses %s", (link) => expect(() => parseLink(link)).toThrow());
  it("takes a link as typed", () => expect(parseLink(" https://a.example/x y.pdf#page=2 ").href).toBe("https://a.example/x%20y.pdf"));
});

describe("openLink", () => {
  it("follows redirects and tells where they led", async () => {
    answers({ status: 302, location: "/files/b.pdf" }, { status: 200 });
    expect((await open("https://a.example/get")).url.href).toBe("https://a.example/files/b.pdf");
  });

  it("refuses a name that leads home, also after a redirect", async () => {
    resolvesTo({ "home.example": "192.168.1.10" });
    answers({ status: 200 });
    await expect(open("https://home.example/")).rejects.toMatchObject({ status: 400 });
    for (const location of ["https://home.example/", "https://127.0.0.1/", "http://a.example/"]) {
      answers({ status: 301, location }, { status: 200 });
      await expect(open("https://a.example/")).rejects.toMatchObject({ status: 400 });
    }
  });

  it("gives up on endless redirects, and says what a website refused", async () => {
    answers(...Array(10).fill({ status: 302, location: "/again" }));
    await expect(open("https://a.example/")).rejects.toMatchObject({ status: 422 });
    expect(net.request).toHaveBeenCalledTimes(6);
    answers({ status: 403 });
    await expect(open("https://a.example/")).rejects.toMatchObject({ message: expect.stringMatching(/Download it yourself/) });
  });
});
