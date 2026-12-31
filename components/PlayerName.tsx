import Link from "next/link";
import { PlayerMark } from "@/components/PlayerPiece";
import type { GamePlayPlayer } from "@/types/play";

/**
 * A player of a play: tracked ones have a piece of their colour and link to their
 * page, guests are just names. With `onTrackGuest` a guest's name is a button.
 */
export function PlayerName({
  player,
  onTrackGuest,
}: {
  player: GamePlayPlayer;
  onTrackGuest?: (name: string) => void;
}) {
  if (!player.playerId) {
    return (
      <>
        {onTrackGuest ? (
          <button
            type="button"
            onClick={() => onTrackGuest(player.name)}
            aria-label={`Track ${player.name}`}
            title="Guest: make a tracked player"
            // The ::after is the finger's target
            className="relative cursor-pointer rounded-sm text-left outline-ring [overflow-wrap:anywhere] after:absolute after:-inset-x-1.5 after:-inset-y-2.5 hover:underline focus-visible:outline-2 md:after:hidden"
          >
            {player.name}
          </button>
        ) : (
          player.name
        )}
        <span className="sr-only"> (guest)</span>
      </>
    );
  }
  return (
    <>
      {player.color !== undefined && <PlayerMark color={player.color} />}
      <Link href={`/players/${player.playerId}`} className="hover:underline">
        {player.label ?? player.name}
      </Link>
    </>
  );
}
