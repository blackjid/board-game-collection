"use client";

import { createContext, useContext } from "react";

import { playerColor } from "@/lib/player-colors";
import { DEFAULT_PIECE, PIECE_SHAPES, type PlayerPiece as Piece } from "@/lib/player-piece";
import { cn } from "@/lib/utils";

const PieceContext = createContext<Piece>(DEFAULT_PIECE);

/** The collection's piece, for every page inside */
export const PlayerPieceProvider = PieceContext.Provider;

export const usePlayerPiece = () => useContext(PieceContext);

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
  const chosen = usePlayerPiece();
  const { viewBox, path, letter } = PIECE_SHAPES[piece ?? chosen];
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
