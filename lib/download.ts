// Client-safe: save a file served by our own API. No server imports here.
import { ApiError } from "./api-client";

/**
 * The export to ask for. Spreadsheets in locales with a decimal comma (Spanish,
 * German) split CSV on ";", so the browser's locale picks the separator.
 */
export function exportUrl(name: "plays" | "collection", format: "csv" | "json") {
  const semicolon = format === "csv" && (1.1).toLocaleString().includes(",");
  return `/api/export/${name}?format=${format}${semicolon ? "&separator=semicolon" : ""}`;
}

/** Fetch `url` and save the answer under its file name. Throws ApiError. */
export async function downloadFile(url: string) {
  let response: Response;
  let blob: Blob;
  try {
    response = await fetch(url);
    blob = await response.blob();
  } catch {
    throw new ApiError("Could not reach the server. Check your connection.", 0);
  }
  if (!response.ok) {
    const body = await blob.text().then(JSON.parse).catch(() => null);
    throw new ApiError(body?.error ?? `Request failed (HTTP ${response.status})`, response.status);
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "export";
  link.click();
  // Some browsers read the blob after click() returns
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
