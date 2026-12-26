import type { GamePlayData, PlayPrefill } from "@/types/play";

/** "Play again": the same players, location and expansions; no winners */
export function playAgain(play: GamePlayData): PlayPrefill {
  return {
    players: play.players.map((p) => ({
      name: p.name,
      playerId: p.playerId ?? null,
      isGuest: !p.playerId,
      label: p.label,
    })),
    expansions: play.expansionsUsed,
    location: play.location ?? "",
    savedLocationId: play.savedLocationId,
  };
}
