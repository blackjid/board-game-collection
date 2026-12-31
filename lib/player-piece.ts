/** The piece that stands for a player: one choice for the whole collection */
export const PLAYER_PIECES = { meeple: "Meeple", pawn: "Pawn" } as const;

export type PlayerPiece = keyof typeof PLAYER_PIECES;

export const DEFAULT_PIECE: PlayerPiece = "meeple";

export const isPlayerPiece = (value: unknown): value is PlayerPiece =>
  typeof value === "string" && Object.hasOwn(PLAYER_PIECES, value);

export const PIECE_SHAPES: Record<PlayerPiece, { viewBox: string; path: string; letter: { x: number; y: number; size: number } }> = {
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
