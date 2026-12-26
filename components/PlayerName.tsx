import Link from "next/link";
import type { GamePlayPlayer } from "@/types/play";

/** A player of a play: tracked ones link to their page, guests are just names */
export function PlayerName({ player }: { player: GamePlayPlayer }) {
  if (!player.playerId) return <>{player.name}</>;
  return (
    <Link href={`/players/${player.playerId}`} className="hover:underline">
      {player.label ?? player.name}
    </Link>
  );
}
