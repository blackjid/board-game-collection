"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, Dice6, History } from "lucide-react";

import { ErrorNote } from "@/components/ErrorNote";
import { PhoneSearch } from "@/components/home/PhoneSearch";
import { Rating } from "@/components/Rating";
import { apiFetch } from "@/lib/api-client";
import { searchGames, type SearchGame } from "@/lib/search-games";

/** Enough to scroll through; typing finds the rest */
const SHOWN = 50;
const ROW = "flex min-h-14 items-center gap-3 border-b py-1.5 text-[15px]";

/**
 * Search on a phone's pages other than the lists of games, which search
 * themselves: the same button and field, with the games found over the page.
 * Closing it leaves the page as it was. `withPlays`: also offers their plays.
 */
export function PageSearch({ withPlays }: { withPlays: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [games, setGames] = useState<SearchGame[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    let current = true;
    apiFetch<{ games: SearchGame[] }>("/api/search")
      .then((answer) => {
        if (!current) return;
        setGames(answer.games);
        setError(null);
      })
      .catch((e) => current && setError(e));
    return () => {
      current = false;
    };
  }, [open, attempt]);

  // The page under it can be neither read, tabbed into nor scrolled
  useEffect(() => {
    if (!open) return;
    const page = document.getElementById("content");
    const { overflow } = document.body.style;
    page?.setAttribute("inert", "");
    document.body.style.overflow = "hidden";
    return () => {
      page?.removeAttribute("inert");
      document.body.style.overflow = overflow;
    };
  }, [open]);

  const leave = () => {
    setOpen(false);
    setQuery("");
  };
  const close = () => {
    leave();
    // The button is back once this has rendered
    setTimeout(() => button.current?.focus());
  };

  const found = searchGames(games ?? [], query);
  const played = withPlays && query.trim() ? found.filter((game) => game.plays) : [];

  return (
    <>
      {open && (
        <div
          role="region"
          aria-label="Games found"
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="fixed inset-0 z-30 overflow-y-auto overscroll-contain bg-background px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(var(--tab-bar)+1rem)] md:hidden print:hidden"
        >
          <p role="status" className="sr-only">
            {games && query.trim() && `${found.length} ${found.length === 1 ? "game" : "games"}`}
          </p>
          {error && !games ? (
            <ErrorNote error={error} onRetry={() => setAttempt(attempt + 1)} />
          ) : !games ? (
            <p className="py-3 text-[15px] text-muted-foreground">Loading games...</p>
          ) : found.length === 0 ? (
            <p className="py-3 text-[15px] text-muted-foreground">
              {query.trim() ? `No game called “${query.trim()}”.` : "No games yet."}
            </p>
          ) : (
            <>
              <h2 className="pb-1 text-[15px] font-semibold">Games</h2>
              <ul>
                {found.slice(0, SHOWN).map((game) => (
                  <li key={game.id}>
                    <Link href={`/game/${game.id}`} onClick={leave} className={ROW}>
                      <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                        {game.image ? (
                          <Image src={game.image} alt="" width={88} height={88} sizes="44px" className="size-full object-cover" />
                        ) : (
                          <Dice6 className="size-5 text-muted-foreground" aria-hidden />
                        )}
                      </span>
                      <span className="line-clamp-2 min-w-0 flex-1 font-medium">{game.name}</span>
                      <Rating value={game.rating} className="text-sm" />
                    </Link>
                  </li>
                ))}
              </ul>
              {found.length > SHOWN && (
                <p className="py-3 text-sm text-muted-foreground">Type a name to find the others.</p>
              )}
              {played.length > 0 && (
                <>
                  <h2 className="pt-6 pb-1 text-[15px] font-semibold">Plays</h2>
                  <ul>
                    {played.slice(0, SHOWN).map((game) => (
                      <li key={game.id}>
                        <Link href={`/plays?game=${game.id}`} onClick={leave} className={ROW}>
                          <History className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                          <span className="line-clamp-2 min-w-0 flex-1 font-medium">{game.name}</span>
                          <span className="shrink-0 text-sm text-muted-foreground">
                            {game.plays} {game.plays === 1 ? "play" : "plays"}
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      )}
      <PhoneSearch
        query={query}
        onQuery={setQuery}
        open={open}
        onOpen={() => setOpen(true)}
        onClose={close}
        input={input}
        button={button}
      />
    </>
  );
}
