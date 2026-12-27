"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import Image from "next/image";
import { Clock, Dices, Heart, Star, X } from "lucide-react";
import { PlayerTag } from "@/components/PlayerTag";
import { Rating } from "@/components/Rating";
import type { PickGame } from "@/lib/picker";
import { cn } from "@/lib/utils";

interface SwipeIndicators {
  showLike: boolean;
  showNope: boolean;
  showPick: boolean;
  pickLabel?: string;
}

export function GameCardDisplay({
  game,
  swipeIndicators,
}: {
  game: PickGame;
  swipeIndicators?: SwipeIndicators;
}) {
  const playtime = game.minPlaytime || game.maxPlaytime;

  return (
    <div className="h-full flex flex-col rounded-2xl border bg-card text-card-foreground overflow-hidden">
      {/* Game Image */}
      <div className="aspect-[4/3] grow min-h-0 relative bg-muted overflow-hidden">
        {game.image ? (
          <>
            {/* Blurred background layer */}
            <Image
              src={game.image}
              alt=""
              aria-hidden="true"
              fill
              sizes="500px"
              className="object-cover blur-3xl saturate-150 opacity-60 scale-[3]"
              draggable={false}
            />

            {/* Main image - shown at natural aspect ratio, never cropped */}
            <Image
              src={game.image}
              alt={game.name}
              fill
              sizes="(max-width: 640px) 100vw, 500px"
              className="object-contain z-10 drop-shadow-lg p-3 short:p-1"
              draggable={false}
            />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
            <Dices className="size-10" />
          </div>
        )}

        {/* Swipe indicators */}
        {swipeIndicators?.showLike && (
          <Stamp className="border-success text-success">
            <Heart className="size-7 fill-current" /> Maybe
          </Stamp>
        )}
        {swipeIndicators?.showNope && (
          <Stamp className="border-destructive text-destructive">
            <X className="size-7" /> Nope
          </Stamp>
        )}
        {swipeIndicators?.showPick && (
          <Stamp className="border-primary bg-primary text-primary-foreground">
            <Star className="size-7 fill-current" /> {swipeIndicators.pickLabel ?? "This one!"}
          </Stamp>
        )}

        {/* One row for both, so they cannot overlap on a low card */}
        <div className="absolute bottom-2 left-2 right-2 z-20 flex flex-wrap items-center gap-1.5">
          {game.isExpansion && (
            <span className="rounded-md border bg-background px-2 py-0.5 text-xs font-semibold">
              Expansion
            </span>
          )}
          {!!game.reasons?.length && (
            <ul aria-label="Why this game" className="flex flex-wrap gap-1.5">
              {game.reasons.map((reason) => (
                <li key={reason} className="bg-primary text-primary-foreground px-2 py-0.5 rounded-md text-xs font-semibold">
                  {reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Game Info */}
      <div className="p-4 short:p-2 flex flex-col items-center justify-center text-center gap-2 short:gap-1 shrink-0">
        <div>
          <h2 className="text-2xl short:text-lg font-semibold tracking-tight line-clamp-2">
            {game.name}
          </h2>
          {game.yearPublished && (
            <p className="text-muted-foreground text-sm short:hidden">{game.yearPublished}</p>
          )}
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center items-center text-sm text-muted-foreground">
          {!!game.rating && <Rating value={game.rating} className="text-lg short:text-base" />}
          <PlayerTag game={game} />
          {!!playtime && (
            <span className="flex items-center gap-1">
              <Clock className="size-3.5" />
              {playtime} min
            </span>
          )}
          {!!game.minAge && <span>Age {game.minAge}+</span>}
          {!!game.weight && <span>Weight {game.weight.toFixed(1)}</span>}
        </div>

        {game.categories.length > 0 && (
          <p className="text-muted-foreground text-xs line-clamp-1 short:hidden">
            {game.categories.slice(0, 3).join(" · ")}
          </p>
        )}
      </div>
    </div>
  );
}

/** What letting go of the card will do */
function Stamp({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
      <div className={cn("flex items-center gap-3 rounded-2xl border-2 bg-background px-6 py-3 text-2xl font-bold shadow-xl", className)}>
        {children}
      </div>
    </div>
  );
}

// A diagonal swipe must not count as up: that can cast a limited vote
const isUp = ({ x, y }: { x: number; y: number }, distance: number) =>
  -y > distance && -y > 1.5 * Math.abs(x);

interface SwipeCardProps {
  game: PickGame;
  isTop: boolean;
  onSwipeLeft: () => void | Promise<unknown>;
  onSwipeRight: () => void | Promise<unknown>;
  onSwipeUp?: () => void | Promise<unknown>;
  /** What swiping up does, if not "This one!" */
  upLabel?: string;
}

function SwipeCard({ game, isTop, onSwipeLeft, onSwipeRight, onSwipeUp, upLabel }: SwipeCardProps) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });

  const handleStart = (clientX: number, clientY: number) => {
    if (!isTop) return;
    setIsDragging(true);
    setStartPos({ x: clientX, y: clientY });
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (!isDragging) return;
    setPosition({ x: clientX - startPos.x, y: clientY - startPos.y });
  };

  const cancel = () => {
    setIsDragging(false);
    setPosition({ x: 0, y: 0 });
  };

  const handleEnd = async () => {
    if (!isDragging) return;
    setIsDragging(false);

    const threshold = 100;
    if (onSwipeUp && isUp(position, 80)) await onSwipeUp();
    else if (position.x > threshold) await onSwipeRight();
    else if (position.x < -threshold) await onSwipeLeft();
    // A swipe that counted unmounts this card; otherwise it snaps back
    setPosition({ x: 0, y: 0 });
  };

  const showPick = !!onSwipeUp && isUp(position, 50);

  return (
    <div
      className={`absolute inset-0 rounded-2xl shadow-2xl cursor-grab active:cursor-grabbing transition-transform ${isDragging ? "" : "duration-300"}`}
      style={{
        transform: `translate(${position.x}px, ${position.y}px) rotate(${position.x * 0.1}deg) scale(${isTop ? 1 : 0.95})`,
        opacity: isTop ? 1 : 0.5,
        zIndex: isTop ? 10 : 5,
      }}
      onMouseDown={(e) => handleStart(e.clientX, e.clientY)}
      onMouseMove={(e) => handleMove(e.clientX, e.clientY)}
      onMouseUp={handleEnd}
      onMouseLeave={handleEnd}
      // A second finger means the user is zooming, not swiping
      onTouchStart={(e) => (e.touches.length > 1 ? cancel() : handleStart(e.touches[0].clientX, e.touches[0].clientY))}
      onTouchMove={(e) => handleMove(e.touches[0].clientX, e.touches[0].clientY)}
      onTouchEnd={handleEnd}
      onTouchCancel={cancel}
    >
      <GameCardDisplay
        game={game}
        swipeIndicators={{
          showLike: !showPick && position.x > 50,
          showNope: !showPick && position.x < -50,
          showPick,
          pickLabel: upLabel,
        }}
      />
    </div>
  );
}

/** The top two cards of a deck; `children` replaces them once it is used up */
export function CardStack({
  games,
  index,
  children,
  ...handlers
}: {
  games: PickGame[];
  index: number;
  children: ReactNode;
} & Pick<SwipeCardProps, "onSwipeLeft" | "onSwipeRight" | "onSwipeUp" | "upLabel">) {
  return (
    <div className="flex-1 min-h-0 flex items-center justify-center p-4 short:py-1">
      <div className="relative w-full max-w-sm h-full max-h-[34rem]">
        {index < games.length
          ? games
              .slice(index, index + 2)
              .map((game, i) => <SwipeCard key={game.id} game={game} isTop={i === 0} {...handlers} />)
          : children}
      </div>
    </div>
  );
}

// A click must not leave focus on the button, or the arrow keys would stop working
const keepFocus = (event: MouseEvent) => event.preventDefault();

const TONES = {
  nope: "border border-input bg-card text-destructive hover:bg-muted",
  pick: "bg-primary text-primary-foreground shadow-lg hover:bg-[color-mix(in_oklab,var(--primary),var(--foreground)_10%)]",
  maybe: "border border-input bg-card text-success hover:bg-muted",
};

export function VoteButton({
  tone,
  label,
  size,
  onClick,
  disabled,
  children,
}: {
  tone: keyof typeof TONES;
  label: string;
  /** Size classes of the button and of its icon */
  size: [string, string];
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onMouseDown={keepFocus}
      // Holding Enter on a focused button would click it over and over
      onKeyDown={(e) => e.repeat && e.preventDefault()}
      onClick={disabled ? undefined : onClick}
      // Not `disabled`: that would drop keyboard focus from the button just used
      aria-disabled={disabled || undefined}
      className={`${size[0]} ${TONES[tone]} rounded-full flex items-center justify-center transition-colors aria-disabled:opacity-40`}
    >
      <span className={size[1]}>{children}</span>
    </button>
  );
}

export function DeckProgress({ index, total }: { index: number; total: number }) {
  const current = Math.min(index + 1, total);
  return (
    <div className="w-full max-w-sm mx-auto px-4 pb-4 short:pb-1">
      <div className="flex items-center gap-3">
        <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${total ? (current / total) * 100 : 0}%` }}
          />
        </div>
        <span className="text-muted-foreground text-xs tabular-nums whitespace-nowrap">
          {current} / {total}
        </span>
      </div>
    </div>
  );
}
