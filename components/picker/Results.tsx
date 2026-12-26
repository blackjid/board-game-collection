import { LogThisPlay } from "@/components/LogThisPlay";
import type { PickGame } from "@/lib/picker";
import { useSignedIn } from "@/lib/signed-in";
import { Icons } from "./icons";
import { ScrollScreen } from "./ScrollScreen";
import { GameCardDisplay } from "./SwipeCard";

/** The game a solo player ended up with */
export function Results({ game, onDone }: { game: PickGame; onDone: () => void }) {
  const signedIn = useSignedIn();

  return (
    <ScrollScreen>
      <div className="max-w-md w-full text-center animate-in fade-in zoom-in-95 duration-500">
        <h1 className="text-sm sm:text-lg font-medium text-stone-400 mb-2 sm:mb-4">
          Tonight you&apos;re playing...
        </h1>
        <div className="shadow-2xl rounded-2xl overflow-hidden mb-4 sm:mb-8">
          <GameCardDisplay game={game} />
        </div>
        {signedIn && <LogThisPlay game={game} className="mx-auto mb-3" />}
        <button
          onClick={onDone}
          className={
            signedIn
              ? "text-stone-400 hover:text-white px-6 py-2 font-medium flex items-center gap-2 justify-center mx-auto"
              : "bg-amber-500 hover:bg-amber-400 text-black px-6 py-3 sm:px-8 sm:py-4 rounded-full font-bold text-base sm:text-lg transition-all flex items-center gap-2 justify-center mx-auto"
          }
        >
          Let&apos;s Play! <span className="w-5 h-5">{Icons.dice}</span>
        </button>
      </div>
    </ScrollScreen>
  );
}
