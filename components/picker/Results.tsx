import { Dices } from "lucide-react";
import { LogThisPlay } from "@/components/LogThisPlay";
import { Button } from "@/components/ui/button";
import type { PickGame } from "@/lib/picker";
import { useSignedIn } from "@/lib/signed-in";
import { cn } from "@/lib/utils";
import { BIG_BUTTON, ScrollScreen } from "./ScrollScreen";
import { GameCardDisplay } from "./SwipeCard";

/** The game a solo player ended up with */
export function Results({ game, onDone }: { game: PickGame; onDone: () => void }) {
  const signedIn = useSignedIn();

  return (
    <ScrollScreen>
      <div className="max-w-sm w-full text-center animate-in fade-in zoom-in-95 duration-500">
        <h1 className="text-lg font-medium text-muted-foreground mb-3 short:mb-2">
          Tonight you&apos;re playing...
        </h1>
        <div className="shadow-2xl rounded-2xl mb-5 short:mb-3 short:max-w-72 short:mx-auto">
          <GameCardDisplay game={game} />
        </div>
        {signedIn && <LogThisPlay game={game} className={cn(BIG_BUTTON, "w-full mb-2")} />}
        <Button
          variant={signedIn ? "ghost" : "default"}
          onClick={onDone}
          className={signedIn ? "h-11 px-6" : cn(BIG_BUTTON, "w-full")}
        >
          Let&apos;s Play! <Dices className="size-5" />
        </Button>
      </div>
    </ScrollScreen>
  );
}
