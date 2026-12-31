import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getGamePlaysPage } from "@/lib/plays";
import { getPlayFilterOptions, getPlaySummary } from "@/lib/play-calendar";
import { getActiveGames, getPreviouslyOwnedGames } from "@/lib/games";
import { getPlayerIdOfUser } from "@/lib/players";
import { PlaysClient } from "./PlaysClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Plays" };

interface PlaysPageProps {
  searchParams: Promise<{ game?: string | string[]; player?: string | string[] }>;
}

export default async function PlaysPage({ searchParams }: PlaysPageProps) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect("/login?redirect=/plays");
  }

  const { game, player } = await searchParams;
  const one = (value?: string | string[]) => (typeof value === "string" && value) || undefined;
  const filters = { gameId: one(game), playerId: one(player) };

  const [plays, summary, options, games, previous, you] = await Promise.all([
    getGamePlaysPage({ ...filters, limit: 100 }),
    getPlaySummary(filters),
    getPlayFilterOptions(),
    getActiveGames(),
    getPreviouslyOwnedGames(),
    getPlayerIdOfUser(currentUser.id),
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
      summary={summary}
      filters={filters}
      filterOptions={options}
      you={you}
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
