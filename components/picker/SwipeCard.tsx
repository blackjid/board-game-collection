"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import Image from "next/image";
import type { PickGame } from "@/lib/picker";
import { getRatingColor } from "@/lib/utils";
import { Icons } from "./icons";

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
  return (
    <div className="h-full flex flex-col bg-gradient-to-b from-stone-800 to-stone-900 rounded-2xl overflow-hidden">
      {/* Game Image */}
      <div className="aspect-[4/3] min-h-0 relative bg-stone-800 overflow-hidden">
        {game.image ? (
          <>
            {/* Blurred background layer */}
            <div className="absolute inset-0 overflow-hidden">
              <Image
                src={game.image}
                alt=""
                aria-hidden="true"
                fill
                sizes="500px"
                className="object-cover blur-3xl saturate-150 opacity-80 scale-[3]"
                draggable={false}
              />
            </div>

            {/* Subtle vignette overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-black/20" />

            {/* Main image - shown at natural aspect ratio, never cropped */}
            <Image
              src={game.image}
              alt={game.name}
              fill
              sizes="(max-width: 640px) 100vw, 500px"
              className="object-contain z-10 drop-shadow-lg"
              draggable={false}
            />
          </>
        ) : (
          <div className="w-full h-full bg-stone-700 flex items-center justify-center text-stone-400">
            <span className="w-8 h-8">{Icons.dice}</span>
          </div>
        )}

        {/* Swipe indicators - subtle overlays */}
        {swipeIndicators?.showLike && (
          <div className="absolute inset-0 bg-emerald-500/20 z-20 flex items-center justify-center pointer-events-none">
            <div className="bg-emerald-700/90 backdrop-blur-sm text-white px-6 py-3 rounded-2xl flex items-center gap-3">
              <span className="w-8 h-8">{Icons.heart}</span>
              <span className="text-2xl font-bold">Maybe</span>
            </div>
          </div>
        )}
        {swipeIndicators?.showNope && (
          <div className="absolute inset-0 bg-red-500/20 z-20 flex items-center justify-center pointer-events-none">
            <div className="bg-red-500/90 backdrop-blur-sm text-white px-6 py-3 rounded-2xl flex items-center gap-3">
              <span className="w-8 h-8">{Icons.x}</span>
              <span className="text-2xl font-bold">Nope</span>
            </div>
          </div>
        )}
        {swipeIndicators?.showPick && (
          <div className="absolute inset-0 bg-amber-500/30 z-20 flex items-center justify-center pointer-events-none">
            <div className="bg-amber-500 text-black px-8 py-4 rounded-2xl flex items-center gap-3 shadow-xl">
              <span className="w-8 h-8">{Icons.star}</span>
              <span className="text-2xl font-black">{swipeIndicators.pickLabel ?? "This one!"}</span>
            </div>
          </div>
        )}

        {!!game.reasons?.length && (
          <ul
            aria-label="Why this game"
            className="absolute bottom-2 left-2 right-2 z-20 flex flex-wrap gap-1.5"
          >
            {game.reasons.map((reason) => (
              <li key={reason} className="bg-amber-500 text-black px-2 py-0.5 rounded-full text-xs font-bold">
                {reason}
              </li>
            ))}
          </ul>
        )}

        {game.isExpansion && (
          <div className="absolute top-3 left-3 z-20 bg-purple-600 text-white px-2 py-0.5 rounded-full text-xs font-bold">
            Expansion
          </div>
        )}
      </div>

      {/* Game Info */}
      <div className="p-5 short:p-2 flex flex-col items-center text-center flex-1 shrink-0">
        <div className="mb-3 short:mb-1">
          <h2 className="text-2xl short:text-lg font-black text-white mb-1 short:mb-0 line-clamp-2">
            {game.name}
          </h2>
          {game.yearPublished && (
            <p className="text-stone-400 text-sm short:hidden">{game.yearPublished}</p>
          )}
        </div>

        <div className="mt-auto">
          {/* Stats badges - rating prominent, others subtle */}
          <div className="flex flex-wrap gap-1.5 justify-center items-center mb-3 short:mb-0">
            {game.rating && (
              <span
                className="px-3 py-1 rounded-full flex items-center gap-1.5 font-black text-base text-stone-950 shadow-md"
                style={{
                  backgroundColor: getRatingColor(game.rating),
                  boxShadow: `0 2px 12px ${getRatingColor(game.rating)}50`,
                }}
              >
                <span className="w-4 h-4">{Icons.star}</span>
                {game.rating.toFixed(1)}
              </span>
            )}
            {game.minPlayers && game.maxPlayers && (
              <span className="bg-white/5 text-stone-400 px-2 py-1 rounded-full text-xs flex items-center gap-1">
                <span className="w-3 h-3">{Icons.users}</span>
                {game.minPlayers === game.maxPlayers
                  ? game.minPlayers
                  : `${game.minPlayers}-${game.maxPlayers}`}
              </span>
            )}
            {(game.minPlaytime || game.maxPlaytime) && (
              <span className="bg-white/5 text-stone-400 px-2 py-1 rounded-full text-xs flex items-center gap-1">
                <span className="w-3 h-3">{Icons.clock}</span>
                {game.minPlaytime || game.maxPlaytime}m
              </span>
            )}
            {game.minAge && (
              <span className="bg-white/5 text-stone-400 px-2 py-1 rounded-full text-xs">
                {game.minAge}+
              </span>
            )}
          </div>

          {game.categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5 justify-center short:hidden">
              {game.categories.slice(0, 3).map((cat, i) => (
                <span key={i} className="bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded text-xs">
                  {cat}
                </span>
              ))}
            </div>
          )}
        </div>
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
      className={`absolute inset-0 shadow-2xl cursor-grab active:cursor-grabbing transition-transform ${isDragging ? "" : "duration-300"}`}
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
      <div className="relative w-full max-w-sm h-full max-h-[32rem]">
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
  nope: "bg-red-500/20 hover:bg-red-500/40 text-red-400",
  pick: "bg-amber-500 hover:bg-amber-400 text-amber-900 shadow-lg shadow-amber-500/30",
  maybe: "bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400",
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
      className={`${size[0]} ${TONES[tone]} rounded-full flex items-center justify-center transition-all hover:scale-110 aria-disabled:opacity-40 aria-disabled:hover:scale-100`}
    >
      <span className={size[1]}>{children}</span>
    </button>
  );
}

export function DeckProgress({ index, total }: { index: number; total: number }) {
  const current = Math.min(index + 1, total);
  return (
    <div className="px-6 pb-4 short:pb-1">
      <div className="flex items-center gap-3">
        <div className="flex-1 h-1.5 bg-stone-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300"
            style={{ width: `${total ? (current / total) * 100 : 0}%` }}
          />
        </div>
        <span className="text-stone-400 text-xs whitespace-nowrap">
          {current} / {total}
        </span>
      </div>
    </div>
  );
}
