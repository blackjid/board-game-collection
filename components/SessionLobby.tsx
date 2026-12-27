"use client";

import { Check, Crown, LoaderCircle, Play, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlayerInfo } from "@/lib/socket-events";
import { cn } from "@/lib/utils";
import { BIG_BUTTON } from "./picker/ScrollScreen";

interface SessionLobbyProps {
  sessionCode: string;
  players: PlayerInfo[];
  totalGames: number;
  /** Games that matched, when more than were dealt */
  matchedGames?: number;
  isHost: boolean;
  onShowQR: () => void;
  onStartPicking: () => void;
}

export default function SessionLobby({
  sessionCode,
  players,
  totalGames,
  matchedGames,
  isHost,
  onShowQR,
  onStartPicking,
}: SessionLobbyProps) {
  return (
    // The list of players gives way first, so the button stays on the screen
    <div data-allow-scroll className="h-full overflow-y-auto flex flex-col justify-center-safe gap-5 short:gap-3 w-full max-w-md mx-auto px-4 pt-18 short:pt-16 pb-6 short:pb-3 text-center animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="shrink-0">
        <p className="text-muted-foreground text-sm mb-1">Session Code</p>
        <h1 className="text-5xl short:text-4xl font-semibold tracking-[0.2em] mb-2">
          {sessionCode}
        </h1>
        <p className="text-muted-foreground text-sm">
          {totalGames} games to pick from
          {matchedGames && matchedGames > totalGames ? ` (of ${matchedGames} that match)` : ""}
        </p>
      </div>

      <div className="min-h-32 flex flex-col text-left">
        <div className="flex items-center justify-between gap-3 mb-2 min-h-11">
          <h2 className="font-semibold">Players ({players.length})</h2>
          {isHost && (
            <Button variant="outline" onClick={onShowQR} className="h-11 rounded-xl">
              <QrCode /> Share
            </Button>
          )}
        </div>

        <ul data-allow-scroll className="min-h-0 overflow-y-auto divide-y rounded-xl border bg-card">
          {players.map((player) => (
            <li key={player.id} className="flex items-center gap-3 px-4 py-2.5">
              <span
                aria-hidden="true"
                className="size-9 shrink-0 rounded-full bg-muted flex items-center justify-center font-semibold"
              >
                {player.name.charAt(0).toUpperCase()}
              </span>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{player.name}</span>
                  {player.isHost && <Crown className="size-4 shrink-0 text-primary" />}
                </span>
                <span className="block text-muted-foreground text-xs">
                  {player.status === "done" ? "Ready" : "Waiting..."}
                </span>
              </span>
              {player.status === "done" ? (
                <Check className="size-5 text-success" />
              ) : (
                <LoaderCircle className="size-5 text-muted-foreground animate-spin" />
              )}
            </li>
          ))}
        </ul>

        {players.length === 1 && (
          <p className="text-muted-foreground text-sm mt-2 text-center">
            Waiting for more players to join...
          </p>
        )}
      </div>

      {isHost ? (
        <Button onClick={onStartPicking} className={cn(BIG_BUTTON, "w-full")}>
          <Play className="fill-current" /> Start Picking
        </Button>
      ) : (
        <p className="shrink-0 text-muted-foreground">
          Waiting for the host to start the session...
        </p>
      )}
    </div>
  );
}
