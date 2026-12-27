"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { ErrorNote } from "@/components/ErrorNote";
import { withShareToken } from "@/lib/share";
import { Icons } from "./icons";
import { Results } from "./Results";
import { SwipeDeck } from "./SwipeDeck";
import { usePicker } from "./usePicker";
import { Wizard } from "./Wizard";

/** Fullscreen: nothing behind the picker scrolls or bounces */
function useScrollLock() {
  useEffect(() => {
    const { style } = document.body;
    const original = {
      overflow: style.overflow,
      position: style.position,
      height: style.height,
      width: style.width,
    };
    Object.assign(style, { overflow: "hidden", position: "fixed", height: "100%", width: "100%" });

    // Prevent pull-to-refresh and overscroll
    const preventOverscroll = (e: TouchEvent) => {
      // Dialogs and popovers are portaled outside the picker, and scroll
      if ((e.target as HTMLElement).closest("[data-allow-scroll], [role=dialog]")) return;
      if (e.touches.length > 1) return; // Allow pinch zoom
      e.preventDefault();
    };
    document.addEventListener("touchmove", preventOverscroll, { passive: false });

    // Scroll down to hide URL bar on mobile
    window.scrollTo(0, 1);

    return () => {
      Object.assign(style, original);
      document.removeEventListener("touchmove", preventOverscroll);
    };
  }, []);
}

/** The whole viewport, for the picker and for what shows before it can */
// "dark": these screens are dark in both themes, so their tokens must be too
const SCREEN = "dark fixed inset-0 bg-black";
const CENTERED = `${SCREEN} flex items-center justify-center`;

function Notice({
  title,
  text,
  href,
  action,
}: {
  title: string;
  text: string;
  href: string;
  action: string;
}) {
  return (
    <div className={CENTERED}>
      <div className="text-center px-6">
        <h1 className="text-4xl font-black text-white mb-4">{title}</h1>
        <p className="text-stone-400 mb-8">{text}</p>
        <Link
          href={href}
          className="bg-amber-500 hover:bg-amber-400 text-black px-6 py-3 rounded-full font-bold transition-colors"
        >
          {action}
        </Link>
      </div>
    </div>
  );
}

const CHROME =
  "absolute top-4 z-50 bg-white/10 backdrop-blur-md rounded-full hover:bg-white/20 transition-all flex items-center";
const CHROME_TOP = { top: "calc(1rem + env(safe-area-inset-top))" };

/**
 * The solo picker and the start of a group session, for the whole collection or
 * for one list.
 */
export function Picker({ list }: { list?: { slug: string; token: string | null } }) {
  // Share-token visitors need the token to read the list and to get back to it
  const token = list?.token;
  const picker = usePicker(
    list ? withShareToken(`/api/lists/${list.slug}/pick`, token) : "/api/pick",
    token
  );
  useScrollLock();

  const { games, step, pickedGame } = picker;
  const name = picker.collectionName || (list ? "List" : "My");
  const exitHref = list ? withShareToken(`/lists/${list.slug}`, token) : "/";

  if (picker.loading || picker.creatingSession) {
    return (
      <div className={CENTERED}>
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-6" />
          <p className="text-stone-400 text-lg">
            {picker.creatingSession
              ? "Creating session..."
              : list
                ? "Loading list..."
                : "Loading your collection..."}
          </p>
        </div>
      </div>
    );
  }

  if (picker.notFound) {
    return (
      <Notice
        title="List Not Found"
        text="This list doesn't exist or has been deleted."
        href="/"
        action="Go Home"
      />
    );
  }

  if (picker.loadError) {
    return (
      <div className={`${CENTERED} px-6`}>
        <ErrorNote
          error={picker.loadError}
          fallback={list ? "Failed to load the list" : "Failed to load games"}
          onRetry={picker.retry}
          className="max-w-md"
        />
      </div>
    );
  }

  if (games.length === 0 && picker.otherCount === 0) {
    return list ? (
      <Notice
        title="No Games Ready"
        text="Add games to this list first. New games appear here once they have details."
        href={exitHref}
        action="Go Back"
      />
    ) : (
      <Notice
        title="No Games Yet"
        text="Add some games first. New games appear here once they have details."
        href="/settings?section=collection"
        action="Go to Settings"
      />
    );
  }

  return (
    <div
      className={`${SCREEN} text-white overflow-hidden touch-pan-x touch-pan-y touch-pinch-zoom`}
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {/* Floating background */}
      <div className="absolute inset-0 opacity-10">
        <div className="grid grid-cols-6 md:grid-cols-8 gap-2 p-4">
          {games.slice(0, 24).map((game) => (
            <div key={game.id} className="aspect-square rounded-lg overflow-hidden relative">
              {game.image && (
                <Image src={game.image} alt="" fill sizes="100px" className="object-cover" />
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-black via-black/90 to-black" />

      {step === "welcome" ? (
        <Link href={exitHref} className={`${CHROME} left-4 px-4 py-2 gap-2 text-sm font-medium`} style={CHROME_TOP}>
          <span className="w-4 h-4">{Icons.arrowLeft}</span> Back
        </Link>
      ) : (
        <button
          onClick={picker.goBack}
          className={`${CHROME} left-4 px-4 py-2 gap-2 text-sm font-medium`}
          style={CHROME_TOP}
        >
          <span className="w-4 h-4">{Icons.arrowLeft}</span> Back
        </button>
      )}

      {/* Exit button */}
      <Link
        href={exitHref}
        className={`${CHROME} right-4 w-10 h-10 justify-center`}
        style={CHROME_TOP}
        title={list ? "Exit to list" : "Exit to collection"}
        aria-label={list ? "Exit to list" : "Exit to collection"}
      >
        <span className="w-5 h-5 text-stone-400 hover:text-white">{Icons.x}</span>
      </Link>

      <div className="relative z-10 h-full">
        <Wizard
          picker={picker}
          title={list ? `Pick from ${name}` : "What should we play tonight?"}
          subtitle={
            list
              ? `${games.length} games ready to choose from`
              : picker.includeOthers
                ? `Choose from ${games.length} games across all lists`
                : `Choose from ${games.length} games in ${name} Collection`
          }
        />
        {step === "swipe" && <SwipeDeck picker={picker} />}
        {step === "picked" && pickedGame && <Results game={pickedGame} onDone={picker.restart} />}
      </div>
    </div>
  );
}
