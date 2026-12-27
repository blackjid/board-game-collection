import type { ServerResponse } from "node:http";

/** A route handler puts the size of the file it streams here */
export const DOWNLOAD_LENGTH_HEADER = "x-download-length";

/**
 * Next drops Content-Length from route handler responses, so server.ts sets it.
 * With it the browser shows progress and knows a cut download from a whole one.
 */
export function declareDownloadLength(res: ServerResponse) {
  const writeHead = res.writeHead;
  res.writeHead = function (this: ServerResponse, ...args: unknown[]) {
    const length = this.getHeader(DOWNLOAD_LENGTH_HEADER);
    if (length !== undefined) {
      this.removeHeader(DOWNLOAD_LENGTH_HEADER);
      if (!this.getHeader("content-encoding")) this.setHeader("Content-Length", length);
    }
    return writeHead.apply(this, args as Parameters<typeof writeHead>);
  } as typeof writeHead;
}
