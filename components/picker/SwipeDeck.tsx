"use client";

import { useEffect, useRef } from "react";
import { Dices, Heart, SearchX, Sparkles, Star, Users, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WEIGHTS, playersLabel, timeLabel, type Filters } from "@/lib/picker";
import { BIG_BUTTON } from "./ScrollScreen";
import { CardStack, DeckProgress, VoteButton } from "./SwipeCard";
import type { PickerState } from "./usePicker";
import { usePickerKeys } from "./usePickerKeys";

function Message({
  icon: Icon,
  title,
  text,
  action,
  onAction,
  other,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  action: React.ReactNode;
  onAction: () => void;
  /** A second, quieter way on */
  other?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center px-4">
        <Icon className="size-12 mx-auto mb-4 text-muted-foreground" strokeWidth={1.5} />
        <h2 className="text-2xl font-semibold mb-2">{title}</h2>
        {text && <p className="text-muted-foreground mb-6">{text}</p>}
        <Button onClick={onAction} className={`${BIG_BUTTON} mx-auto flex`}>
          {action}
        </Button>
        {other && (
          <Button variant="ghost" onClick={other.onClick} className="mt-3 h-11">
            {other.label}
          </Button>
        )}
      </div>
    </div>
  );
}

const PILL = "flex items-center gap-1 rounded-md bg-muted px-2.5 py-1 text-xs";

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
    <div ref={deck} tabIndex={-1} className="h-full flex flex-col pt-16 sm:pt-2 outline-none">
      {/* Header with filter pills; from sm it sits between Back and the exit button */}
      <div className="p-4 sm:px-28 short:py-1 flex flex-wrap gap-2 items-center justify-center">
        <span className="text-muted-foreground text-sm">
          {matched > swipeGames.length
            ? `${swipeGames.length} of ${matched} matches`
            : `${matched} matches`}
        </span>
        {filters.players && (
          <span className={PILL}>
            <Users className="size-3 text-muted-foreground" /> {playersLabel(filters.players)}
          </span>
        )}
        {bestOnly && <span className={PILL}>Best with {playersLabel(filters.players!)}</span>}
        {filters.time && <span className={PILL}>{timeLabel(filters.time)}</span>}
        {filters.weight && <span className={PILL}>{WEIGHTS[filters.weight].label}</span>}
        {filters.categories.length > 0 && (
          <span className={PILL}>{filters.categories.length} categories</span>
        )}
        <Button variant="ghost" size="sm" onClick={restart} className="h-10 text-muted-foreground">
          Reset
        </Button>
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
            icon={SearchX}
            title="No matches found"
            text={`Filters: ${filterNames(filters).join(", ") || "none"}`}
            action={bestOnly ? "Turn off best only" : "Start Over"}
            onAction={bestOnly ? picker.dropBestOnly : restart}
            other={bestOnly ? { label: "Start Over", onClick: restart } : undefined}
          />
        ) : maybePile.length > 0 ? (
          <Message
            icon={Sparkles}
            title="You've seen them all!"
            text={`You have ${maybePile.length} games in your maybe pile`}
            action={
              <>
                <Dices className="size-5" />
                Pick from Maybe Pile
              </>
            }
            onAction={pickFromMaybe}
            other={more}
          />
        ) : (
          <Message
            icon={Sparkles}
            title="You've seen them all!"
            action={more ? more.label : "Start Over"}
            onAction={more ? more.onClick : restart}
            other={more ? { label: "Start Over", onClick: restart } : undefined}
          />
        )}
      </CardStack>

      {cardsLeft && (
        <>
          <div className="px-4 py-3 sm:p-6 short:py-1">
            {/* Maybe pile indicator - clickable when it has games */}
            <div className="flex items-center justify-center mb-4 short:mb-2">
              {maybePile.length > 0 ? (
                <Button variant="outline" onClick={pickFromMaybe} className="h-10 rounded-full">
                  <Heart className="fill-current text-success" />
                  <span>
                    {maybePile.length} {maybePile.length === 1 ? "maybe" : "maybes"}
                  </span>
                  <span className="font-semibold text-success">• Pick one!</span>
                </Button>
              ) : (
                <div className="flex h-10 items-center gap-2 text-sm text-muted-foreground [@media(max-height:500px)]:hidden">
                  <Heart className="size-4" />
                  Swipe right to save games
                </div>
              )}
            </div>

            <div className="flex items-center justify-center gap-5 sm:gap-6">
              <VoteButton
                tone="nope"
                label="Nope"
                size={["size-14 sm:size-16", "size-7"]}
                onClick={swipeLeft}
              >
                <X className="size-full" />
              </VoteButton>
              <VoteButton
                tone="pick"
                label="Pick this one"
                size={["size-16 sm:size-20", "size-8"]}
                onClick={swipeUp}
              >
                <Star className="size-full fill-current" />
              </VoteButton>
              <VoteButton
                tone="maybe"
                label="Maybe"
                size={["size-14 sm:size-16", "size-7"]}
                onClick={swipeRight}
              >
                <Heart className="size-full fill-current" />
              </VoteButton>
            </div>
          </div>
          <DeckProgress index={currentIndex} total={swipeGames.length} />
        </>
      )}
      <div className="pb-4 text-center text-muted-foreground text-xs hidden sm:block short:hidden">
        Use arrow keys: Left = Skip, Up = Pick, Right = Maybe
      </div>
    </div>
  );
}
