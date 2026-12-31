/** The piece that stands for a player: one choice for the whole collection */
export const PLAYER_PIECES = { meeple: "Meeple", pawn: "Pawn" } as const;

export type PlayerPiece = keyof typeof PLAYER_PIECES;

export const DEFAULT_PIECE: PlayerPiece = "meeple";

export const isPlayerPiece = (value: unknown): value is PlayerPiece =>
  typeof value === "string" && Object.hasOwn(PLAYER_PIECES, value);
