"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { format } from "date-fns";
import { CloudOff } from "lucide-react";

/** Kept on the device without having been opened */
const VISITOR_PAGES = ["/", "/pick", "/api/pick"];
const SIGNED_IN_PAGES = [...VISITOR_PAGES, "/plays"];

function useServiceWorker(viewer: string | null) {
  useEffect(() => {
    // Only in a secure context: a plain http address has none
    const { serviceWorker } = navigator;
    if (!serviceWorker) return;
    if (process.env.NODE_ENV !== "production") {
      // One left by a production build on this port would serve its old files
      void serviceWorker.getRegistrations().then((all) => all.forEach((one) => one.unregister()));
      return;
    }
    let current = true;
    serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then(() => serviceWorker.ready)
      .then(async ({ active }) => {
        // The first covers may have come before the service worker could see them
        if (document.readyState !== "complete") {
          await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
        }
        if (!current) return;
        active?.postMessage({
          type: "opened",
          viewer: viewer ?? "",
          pages: viewer ? SIGNED_IN_PAGES : VISITOR_PAGES,
          images: [...document.images].filter((image) => image.complete).map((image) => image.currentSrc).filter(Boolean),
        });
      })
      // The app works without it
      .catch((error) => console.warn("Offline support is not available", error));
    return () => {
      current = false;
    };
  }, [viewer]);
}

function subscribeToConnection(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** When the service worker saved this page (public/sw.js), if it is its copy */
function pageSavedAt(): number | null {
  const [page] = performance.getEntriesByType?.("navigation") ?? [];
  const timing = (page as PerformanceNavigationTiming | undefined)?.serverTiming;
  return timing?.find(({ name }) => name === "saved")?.duration || null;
}

/** Registers the service worker, and says when what is shown may be old */
export function OfflineSupport({ viewer }: { viewer: string | null }) {
  useServiceWorker(viewer);
  const router = useRouter();
  const pathname = usePathname();
  const online = useSyncExternalStore(subscribeToConnection, () => navigator.onLine, () => true);
  const [copy, setCopy] = useState<{ savedAt: number; pathname: string } | null>(null);

  useEffect(() => {
    const savedAt = pageSavedAt();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser's answer; the server has none
    if (savedAt) setCopy({ savedAt, pathname: window.location.pathname });
  }, []);

  // Back online: replace the copy with the page itself
  useEffect(() => {
    if (!copy) return;
    const refresh = () => {
      setCopy(null);
      router.refresh();
    };
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [copy, router]);

  // Another page opened without a load came from the server
  const savedAt = copy?.pathname === pathname ? copy.savedAt : null;
  if (online && !savedAt) return null;

  return (
    <p
      role="status"
      className="flex items-center justify-center gap-2 bg-muted px-4 py-2 text-center text-sm text-muted-foreground print:hidden"
    >
      <CloudOff className="size-4 shrink-0" aria-hidden />
      <span>
        {online ? "No connection to the server" : "Offline"}
        {savedAt && ` · saved ${format(savedAt, "d MMM, HH:mm")}`}
      </span>
    </p>
  );
}
