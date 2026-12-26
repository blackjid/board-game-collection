"use client";

import { useEffect, useRef } from "react";
import { TIME_RANGES, playersLabel } from "@/lib/picker";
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
}: {
  icon: React.ReactNode;
  title: string;
  text?: string;
  action: React.ReactNode;
  onAction: () => void;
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
      </div>
    </div>
  );
}

/** The solo swipe deck */
export function SwipeDeck({ picker }: { picker: PickerState }) {
  const { swipeGames, currentIndex, maybePile, filters } = picker;
  const { swipeLeft, swipeRight, swipeUp, pickFromMaybe, restart } = picker;
  const cardsLeft = currentIndex < swipeGames.length;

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
        <span className="text-stone-500 text-sm">{swipeGames.length} matches</span>
        {filters.players && (
          <span className="bg-white/10 px-3 py-1 rounded-full text-xs flex items-center gap-1">
            <span className="text-stone-400 w-3 h-3">{Icons.users}</span>{" "}
            {playersLabel(filters.players)}
          </span>
        )}
        {filters.time && (
          <span className="bg-white/10 px-3 py-1 rounded-full text-xs">
            {TIME_RANGES[filters.time].label}
          </span>
        )}
        {filters.categories.length > 0 && (
          <span className="bg-amber-500/20 text-amber-300 px-3 py-1 rounded-full text-xs">
            {filters.categories.length} categories
          </span>
        )}
        <button onClick={restart} className="text-stone-500 hover:text-white text-xs underline">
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
            text="Try different filters"
            action="Start Over"
            onAction={restart}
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
          />
        ) : (
          <Message
            icon={Icons.sparkles}
            title="You've seen them all!"
            action="Start Over"
            onAction={restart}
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
                <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-stone-800/50 text-stone-500">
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
      <div className="pb-4 text-center text-stone-600 text-xs hidden sm:block">
        Use arrow keys: Left = Skip, Up = Pick, Right = Maybe
      </div>
    </div>
  );
}
