"use client";

/**
 * Tell the service worker (public/sw.js) that what it saved is out of date, though
 * this device sent nothing: an answer was finished by the server. `gone` is the
 * path of a page that must not be kept.
 */
export function savedPagesChanged(gone?: string) {
  // Not there in development, nor on a plain http address
  navigator.serviceWorker?.controller?.postMessage({ type: "changed", gone });
}
