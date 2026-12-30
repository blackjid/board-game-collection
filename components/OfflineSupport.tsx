"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { format } from "date-fns";
import { CloudOff } from "lucide-react";
import { toast } from "sonner";

import { updateOfflineCopy } from "@/lib/offline-copy";
import { sendWaitingPlays, useWaitingPlays } from "@/lib/waiting-plays";

/** Kept on the device without having been opened */
const VISITOR_PAGES = ["/", "/pick", "/api/pick", "/api/search"];
const SIGNED_IN_PAGES = [
  ...VISITOR_PAGES,
  "/plays",
  // What the play form offers
  "/api/plays/defaults",
  "/api/players",
  "/api/locations",
];
/** `online` only says that there is a network, so plays that wait are tried now and then too */
const RETRY_MS = 60_000;

function useServiceWorker(viewer: string | null) {
  useEffect(() => {
    // Only in a secure context: a plain http address has none. Not `!serviceWorker`:
    // Turbopack takes it for always there, and drops the check
    if (!("serviceWorker" in navigator)) return;
    const { serviceWorker } = navigator;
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

/** Keeps the whole collection up to date, on a device where that was asked for */
function useOfflineCopyUpdates(viewer: string | null) {
  useEffect(() => {
    if (!viewer) return;
    const update = () => {
      if (navigator.onLine) void updateOfflineCopy(viewer);
    };
    update();
    window.addEventListener("online", update);
    return () => window.removeEventListener("online", update);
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

/** Sends the plays logged without a connection. WaitingBadge shows those that wait */
function useSendWaitingPlays(viewer: string | null) {
  const router = useRouter();
  const plays = useWaitingPlays(viewer);
  const toSend = plays.some((play) => !play.refused);

  useEffect(() => {
    if (!viewer || !toSend) return;
    const send = async () => {
      if (!navigator.onLine || document.visibilityState !== "visible") return;
      const { sent, refused } = await sendWaitingPlays(viewer);
      // The plays page shows them itself
      if (refused && window.location.pathname !== "/plays") {
        toast.error(refused === 1 ? "1 play needs a fix" : `${refused} plays need a fix`, {
          description: refused === 1 ? "It could not be sent." : "They could not be sent.",
          action: { label: "View", onClick: () => router.push("/plays") },
        });
      }
      if (!sent) return;
      toast.success(sent === 1 ? "Waiting play sent" : `${sent} waiting plays sent`);
      router.refresh();
    };
    const trySend = () => void send().catch((error) => console.warn("Could not send waiting plays", error));
    trySend();
    const timer = setInterval(trySend, RETRY_MS);
    window.addEventListener("online", trySend);
    document.addEventListener("visibilitychange", trySend);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", trySend);
      document.removeEventListener("visibilitychange", trySend);
    };
  }, [viewer, toSend, router]);
}

/** Registers the service worker, sends waiting plays, and says when what is shown may be old */
export function OfflineSupport({ viewer }: { viewer: string | null }) {
  useServiceWorker(viewer);
  useSendWaitingPlays(viewer);
  useOfflineCopyUpdates(viewer);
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
      data-slot="connection-line"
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
