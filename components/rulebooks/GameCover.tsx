import Image from "next/image";
import { Dice6 } from "lucide-react";

/** A game's cover in a row, whole */
export function GameCover({ image }: { image: string | null }) {
  return (
    <span className="flex size-11 shrink-0 items-center justify-center">
      {image ? (
        <Image
          src={image}
          alt=""
          width={88}
          height={88}
          sizes="44px"
          className="h-auto max-h-11 w-auto max-w-11 rounded-[3px] object-contain"
        />
      ) : (
        <Dice6 className="size-5 text-muted-foreground" aria-hidden />
      )}
    </span>
  );
}
