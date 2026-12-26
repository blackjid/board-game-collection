"use client";

import { useEffect, useRef } from "react";
import { WEIGHTS, playersLabel, timeLabel, type Filters } from "@/lib/picker";
import { Icons } from "./icons";
import { CardStack, DeckProgress, VoteButton } from "./SwipeCard";
import type { PickerState } from "./usePicker";
import { usePickerKeys } from "./usePickerKeys";

function Message({
  icon,
  title,
  text,
  action,
  onAction,
  other,
}: {
  icon: React.ReactNode;
  title: string;
  text?: string;
  action: React.ReactNode;
  onAction: () => void;
  /** A second, quieter way on */
  other?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center px-6">
        <span className="text-amber-400 flex justify-center mb-4 w-16 h-16 mx-auto">{icon}</span>
        <h2 className="text-2xl font-bold mb-2">{title}</h2>
        {text && <p className="text-stone-400 mb-6">{text}</p>}
        <button
          onClick={onAction}
          className="bg-amber-500 text-black px-6 py-3 rounded-full font-bold flex items-center gap-2 mx-auto"
        >
          {action}
        </button>
        {other && (
          <button onClick={other.onClick} className="mt-3 text-stone-400 hover:text-white underline">
            {other.label}
          </button>
        )}
      </div>
    </div>
  );
}

/** The filters that narrow the deck, in words */
function filterNames(f: Filters): string[] {
  return [
    f.players ? `${playersLabel(f.players)} players` : "",
    f.players && f.bestOnly ? `Best with ${playersLabel(f.players)}` : "",
    f.kidsPlaying ? "Kids playing" : "",
    f.time ? timeLabel(f.time) : "",
    f.weight ? WEIGHTS[f.weight].label : "",
    f.categories.join(" or "),
    f.includeExpansions ? "" : "Base games only",
  ].filter(Boolean);
}

/** The solo swipe deck; a group only sees it when nothing matched */
export function SwipeDeck({ picker }: { picker: PickerState }) {
  const { swipeGames, matched, currentIndex, maybePile, filters } = picker;
  const { swipeLeft, swipeRight, swipeUp, pickFromMaybe, restart } = picker;
  const cardsLeft = currentIndex < swipeGames.length;
  const more =
    matched > swipeGames.length ? { label: "Deal more", onClick: picker.dealMore } : undefined;
  const bestOnly = filters.bestOnly && !!filters.players;

  // Coming back, focus is still on Back, where Space would leave the deck again
  const deck = useRef<HTMLDivElement>(null);
  useEffect(() => {
    deck.current?.focus({ preventScroll: true });
  }, []);

  usePickerKeys(true, {
    ArrowLeft: swipeLeft,
    ArrowRight: swipeRight,
    ArrowUp: swipeUp,
    " ": swipeUp,
  });

  return (
    <div ref={deck} tabIndex={-1} className="h-full flex flex-col pt-14 sm:pt-0 outline-none">
      {/* Header with filter pills */}
      <div className="p-4 flex flex-wrap gap-2 items-center justify-center">
        <span className="text-stone-400 text-sm">
          {matched > swipeGames.length
            ? `${swipeGames.length} of ${matched} matches`
            : `${matched} matches`}
        </span>
        {filters.players && (
          <span className="bg-white/10 px-3 py-1 rounded-full text-xs flex items-center gap-1">
            <span className="text-stone-400 w-3 h-3">{Icons.users}</span>{" "}
            {playersLabel(filters.players)}
          </span>
        )}
        {bestOnly && (
          <span className="bg-white/10 px-3 py-1 rounded-full text-xs">
            Best with {playersLabel(filters.players!)}
          </span>
        )}
        {filters.time && (
          <span className="bg-white/10 px-3 py-1 rounded-full text-xs">
            {timeLabel(filters.time)}
          </span>
        )}
        {filters.weight && (
          <span className="bg-white/10 px-3 py-1 rounded-full text-xs">
            {WEIGHTS[filters.weight].label}
          </span>
        )}
        {filters.categories.length > 0 && (
          <span className="bg-amber-500/20 text-amber-300 px-3 py-1 rounded-full text-xs">
            {filters.categories.length} categories
          </span>
        )}
        <button onClick={restart} className="text-stone-400 hover:text-white text-xs underline">
          Reset
        </button>
      </div>

      <CardStack
        games={swipeGames}
        index={currentIndex}
        onSwipeLeft={swipeLeft}
        onSwipeRight={swipeRight}
        onSwipeUp={swipeUp}
      >
        {swipeGames.length === 0 ? (
          <Message
            icon={Icons.shrug}
            title="No matches found"
            text={`Filters: ${filterNames(filters).join(", ") || "none"}`}
            action={bestOnly ? "Turn off best only" : "Start Over"}
            onAction={bestOnly ? picker.dropBestOnly : restart}
            other={bestOnly ? { label: "Start Over", onClick: restart } : undefined}
          />
        ) : maybePile.length > 0 ? (
          <Message
            icon={Icons.sparkles}
            title="You've seen them all!"
            text={`You have ${maybePile.length} games in your maybe pile`}
            action={
              <>
                <span className="text-amber-900 w-6 h-6">{Icons.dice}</span>
                Pick from Maybe Pile
              </>
            }
            onAction={pickFromMaybe}
            other={more}
          />
        ) : (
          <Message
            icon={Icons.sparkles}
            title="You've seen them all!"
            action={more ? more.label : "Start Over"}
            onAction={more ? more.onClick : restart}
            other={more ? { label: "Start Over", onClick: restart } : undefined}
          />
        )}
      </CardStack>

      {cardsLeft && (
        <>
          <div className="px-4 py-3 sm:p-6">
            {/* Maybe pile indicator - clickable when it has games */}
            <div className="flex items-center justify-center mb-4 sm:mb-5">
              {maybePile.length > 0 ? (
                <button
                  onClick={pickFromMaybe}
                  className="flex items-center justify-center gap-2 px-4 py-2 rounded-full transition-all bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 hover:scale-105 border border-emerald-500/30"
                >
                  <span className="w-4 h-4">{Icons.heart}</span>
                  <span className="text-sm font-medium">
                    {maybePile.length} {maybePile.length === 1 ? "maybe" : "maybes"}
                  </span>
                  <span className="text-emerald-300 font-bold">• Pick one!</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-stone-800/50 text-stone-400">
                  <span className="w-4 h-4">{Icons.heart}</span>
                  <span className="text-sm">Swipe right to save games</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-center gap-4 sm:gap-6">
              <VoteButton
                tone="nope"
                label="Nope"
                size={["w-12 h-12 sm:w-16 sm:h-16", "w-6 h-6 sm:w-8 sm:h-8"]}
                onClick={swipeLeft}
              >
                {Icons.x}
              </VoteButton>
              <VoteButton
                tone="pick"
                label="Pick this one"
                size={["w-14 h-14 sm:w-20 sm:h-20", "w-6 h-6 sm:w-8 sm:h-8"]}
                onClick={swipeUp}
              >
                {Icons.star}
              </VoteButton>
              <VoteButton
                tone="maybe"
                label="Maybe"
                size={["w-12 h-12 sm:w-16 sm:h-16", "w-5 h-5 sm:w-7 sm:h-7"]}
                onClick={swipeRight}
              >
                {Icons.heart}
              </VoteButton>
            </div>
          </div>
          <DeckProgress index={currentIndex} total={swipeGames.length} />
        </>
      )}
      <div className="pb-4 text-center text-stone-400 text-xs hidden sm:block">
        Use arrow keys: Left = Skip, Up = Pick, Right = Maybe
      </div>
    </div>
  );
}
