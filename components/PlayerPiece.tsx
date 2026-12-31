"use client";

import { createContext, useContext } from "react";

import { playerColor } from "@/lib/player-colors";
import { DEFAULT_PIECE, type PlayerPiece as Piece } from "@/lib/player-piece";
import { cn } from "@/lib/utils";

const PieceContext = createContext<Piece>(DEFAULT_PIECE);

/** The collection's piece, for every page inside */
export const PlayerPieceProvider = PieceContext.Provider;

const SHAPES: Record<Piece, { viewBox: string; path: string; letter: { x: number; y: number; size: number } }> = {
  meeple: {
    viewBox: "0 0 24 24",
    path: "M12 2a4 4 0 0 1 3.9 5C18 7.6 22 9.3 22 11.2c0 1.3-1.6 1.8-4.6 1.8.6 2.8 3 5.6 3.6 7.6.2.9-.3 1.4-1.2 1.4h-4.6c-.6 0-.9-.3-1.1-.8L12 17l-2.1 4.2c-.2.5-.5.8-1.1.8H4.2C3.3 22 2.8 21.5 3 20.6c.6-2 3-4.8 3.6-7.6C3.6 13 2 12.5 2 11.2 2 9.3 6 7.6 8.1 7A4 4 0 0 1 12 2z",
    letter: { x: 12, y: 14.6, size: 8.5 },
  },
  pawn: {
    viewBox: "0 0 30 38",
    path: "M15 1a8 8 0 0 1 5.5 13.8C24 19 25 26 27 32q1 5-3 5H6q-4 0-3-5c2-6 3-13 6.5-17.2A8 8 0 0 1 15 1z",
    letter: { x: 15, y: 32, size: 13 },
  },
};

/** Darker than any player's colour, with a light letter */
export const GUEST_COLOR = "#78716c";

/** A player as a playing piece. Decoration: a name beside it says who it is */
export function PlayerPiece({
  color,
  name,
  piece,
  className,
}: {
  color: string;
  /** Its first letter goes on the piece */
  name?: string;
  /** Another than the collection's, to choose from */
  piece?: Piece;
  className?: string;
}) {
  const chosen = useContext(PieceContext);
  const { viewBox, path, letter } = SHAPES[piece ?? chosen];
  return (
    <svg aria-hidden viewBox={viewBox} className={cn("overflow-visible", className)}>
      <path
        d={path}
        fill={color}
        stroke="#0c0a09"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        className="[stroke-width:var(--piece-line,1.5px)]"
      />
      {name && (
        <text
          x={letter.x}
          y={letter.y}
          textAnchor="middle"
          fontSize={letter.size}
          fontWeight="600"
          fill={color === GUEST_COLOR ? "#fff" : "#0c0a09"}
        >
          {[...name][0]?.toUpperCase()}
        </text>
      )}
    </svg>
  );
}

/** Before a tracked player's name, in their colour */
export function PlayerMark({ color }: { color: number }) {
  return (
    <PlayerPiece
      color={playerColor(color)}
      // A thin line, so that the light colours show on a light page
      className="mr-1 inline-block h-[13px] w-auto -translate-y-px align-middle [--piece-line:0.75px] dark:[--piece-line:0px]"
    />
  );
}
