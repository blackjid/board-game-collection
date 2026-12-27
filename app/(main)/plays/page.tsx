import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getGamePlaysPage } from "@/lib/plays";
import { getActiveGames, getPreviouslyOwnedGames } from "@/lib/games";
import { PlaysClient } from "./PlaysClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Plays" };

export default async function PlaysPage() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect("/login?redirect=/plays");
  }

  const [plays, games, previous] = await Promise.all([
    getGamePlaysPage({ limit: 100 }),
    getActiveGames(),
    getPreviouslyOwnedGames(),
  ]);

  // Simplify games for the selector - only include base games, not expansions
  const toOptions = (list: typeof games) =>
    list
      .filter((g) => !g.isExpansion)
      .map((g) => ({
        id: g.id,
        name: g.name,
        thumbnail: g.thumbnail,
        ...(g.previouslyOwned && { previouslyOwned: true }),
      }));

  return (
    <PlaysClient
      plays={plays}
      games={toOptions(games)}
      previousGames={toOptions(previous)}
      currentUser={{
        id: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.role,
      }}
    />
  );
}
