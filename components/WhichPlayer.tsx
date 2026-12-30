import { Button } from "@/components/ui/button";
import type { PrefillPlayer } from "@/types/play";

/** Asks which of several players with one name is meant */
export function WhichPlayer({
  player,
  onChoose,
}: {
  player: PrefillPlayer;
  onChoose: (updates: Partial<PrefillPlayer>) => void;
}) {
  if (!player.choices) return null;
  return (
    <div className="flex w-full flex-wrap items-center gap-2 text-sm">
      <span className="text-warning">Which {player.name}?</span>
      {player.choices.map((choice) => (
        <Button
          key={choice.playerId}
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-10"
          onClick={() =>
            onChoose({
              name: choice.name,
              playerId: choice.playerId,
              label: choice.label,
              isGuest: false,
              choices: undefined,
            })
          }
        >
          {choice.label} · {choice.plays} {choice.plays === 1 ? "play" : "plays"}
        </Button>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="max-md:h-10"
        onClick={() => onChoose({ isGuest: true, choices: undefined })}
      >
        A guest
      </Button>
    </div>
  );
}
