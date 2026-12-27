// @vitest-environment node
import { describe, it, expect } from "vitest";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { declareDownloadLength } from "./content-length";

describe("declareDownloadLength", () => {
  it("should send the declared size as Content-Length", async () => {
    const server = createServer((_req, res) => {
      declareDownloadLength(res);
      // As Next does: headers first, then the body in pieces
      res.appendHeader("x-download-length", "6");
      res.write("abc");
      res.end("def");
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));

    const response = await fetch(`http://localhost:${(server.address() as AddressInfo).port}`);

    expect(response.headers.get("content-length")).toBe("6");
    expect(response.headers.get("x-download-length")).toBeNull();
    expect(await response.text()).toBe("abcdef");
    server.close();
  });
});
