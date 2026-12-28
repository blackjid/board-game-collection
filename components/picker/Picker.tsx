"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, X } from "lucide-react";
import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { useBack } from "@/lib/use-back";
import { withShareToken } from "@/lib/share";
import { CoverWall } from "./CoverWall";
import { Results } from "./Results";
import { BIG_BUTTON, SOLID } from "./ScrollScreen";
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
const SCREEN = "fixed inset-0 bg-background text-foreground";
const CENTERED = `${SCREEN} flex items-center justify-center`;

function Notice({
  title,
  text,
  link,
  action,
}: {
  title: string;
  text: string;
  link: React.ReactElement;
  action: string;
}) {
  return (
    <div className={CENTERED}>
      <div className="max-w-sm px-6 text-center">
        <h1 className="mb-4 text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mb-8 text-muted-foreground">{text}</p>
        <Button render={link} className={BIG_BUTTON}>
          {action}
        </Button>
      </div>
    </div>
  );
}

// Solid: these sit on the covers
const CHROME = `absolute z-50 h-11 ${SOLID}`;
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
  // Out of the picker: to where it was opened
  const listName = list ? name : "Games";
  const exit = useBack(
    { href: list ? withShareToken(`/lists/${list.slug}`, token) : "/", label: listName },
    /^\/pick/
  );
  const exitLink = <Link href={exit.href} onClick={exit.onClick} />;

  if (picker.loading || picker.creatingSession) {
    return (
      <div className={CENTERED}>
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-6" />
          <p className="text-muted-foreground text-lg">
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
        link={<Link href="/" />}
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
        link={exitLink}
        action="Go Back"
      />
    ) : (
      <Notice
        title="No Games Yet"
        text="Add some games first. New games appear here once they have details."
        link={<Link href="/settings?section=collection" />}
        action="Go to Settings"
      />
    );
  }

  const exitLabel = "Exit the picker";

  return (
    <div
      className={`${SCREEN} overflow-hidden touch-pan-x touch-pan-y touch-pinch-zoom`}
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {step === "welcome" ? (
        <>
          <CoverWall games={games} />
          <Button
            variant="outline"
            render={exitLink}
            className={`${CHROME} left-4 max-w-[60vw]`}
            style={CHROME_TOP}
            title={exitLabel}
          >
            <ArrowLeft /> <span className="truncate">{exit.label}</span>
          </Button>
        </>
      ) : (
        <>
          <Button
            variant="outline"
            onClick={picker.goBack}
            className={`${CHROME} left-4`}
            style={CHROME_TOP}
          >
            <ArrowLeft /> Back
          </Button>
          <Button
            variant="outline"
            size="icon"
            render={exitLink}
            className={`${CHROME} right-4 w-11`}
            style={CHROME_TOP}
            title={exitLabel}
            aria-label={exitLabel}
          >
            <X />
          </Button>
        </>
      )}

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
