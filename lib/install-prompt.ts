"use client";

import { useSyncExternalStore } from "react";
import { INSTALL_PROMPT_CHANGED as CHANGED } from "@/lib/install-prompt-script";

/** Chrome's offer to install the app; other browsers have none */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

declare global {
  interface Window {
    __installPrompt?: InstallPromptEvent | null;
  }
}

export type InstallState = "hidden" | "prompt" | "manual";

function installState(): InstallState {
  const installed =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  if (installed) return "hidden";
  if (window.__installPrompt) return "prompt";
  // A computer without the offer has no steps worth showing
  return isAppleTouch() || /Android/i.test(navigator.userAgent) ? "manual" : "hidden";
}

/** iPads say they are Macs, with a touch screen */
export const isAppleTouch = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

export const useInstallState = () =>
  useSyncExternalStore<InstallState>(subscribe, installState, () => "hidden");

/** Open the browser's prompt. False when it would not: explain the steps instead */
export async function promptInstall(): Promise<boolean> {
  const event = window.__installPrompt;
  if (!event) return false;
  // It opens once only; Chrome sends a new one when it may be asked again
  window.__installPrompt = null;
  try {
    await event.prompt();
    return true;
  } catch {
    return false;
  } finally {
    window.dispatchEvent(new Event(CHANGED));
  }
}
