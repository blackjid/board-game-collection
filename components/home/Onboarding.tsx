import Link from "next/link";
import { Dices, Download, LogIn, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Empty main collection: how to fill it */
export function Onboarding({
  loggedIn,
  isAdmin,
  onAddGames,
}: {
  loggedIn: boolean;
  isAdmin: boolean;
  /** For those who may edit the collection */
  onAddGames?: () => void;
}) {
  return (
    <div className="text-center py-16 sm:py-24">
      <Dices className="mx-auto mb-6 size-16 text-muted-foreground/50" aria-hidden />
      <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-3">No games yet</h2>
      <p className="text-muted-foreground mb-8 max-w-md mx-auto">
        {!loggedIn
          ? "Sign in to add games to this collection."
          : onAddGames
            ? "Search for the games you own and add them."
            : "An admin or collection manager can add games."}
        {isAdmin && " Already keep a list on BoardGameGeek? Import it."}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {!loggedIn && (
          <Button size="lg" render={<Link href="/login" />}>
            <LogIn className="size-5" />
            Sign in
          </Button>
        )}
        {onAddGames && (
          <Button size="lg" onClick={onAddGames}>
            <Plus className="size-5" />
            Add games
          </Button>
        )}
        {isAdmin && (
          <Button size="lg" variant="outline" render={<Link href="/settings?section=boardgamegeek" />}>
            <Download className="size-5" />
            Import from BoardGameGeek
          </Button>
        )}
      </div>
    </div>
  );
}
