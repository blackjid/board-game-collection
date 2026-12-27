import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getPlayerStats } from "@/lib/stats";
import { SiteHeader } from "@/components/SiteHeader";
import { PlayerStatsView } from "@/components/PlayerStatsView";

export const dynamic = "force-dynamic";

// Metadata and page need the same numbers: count once per request
const loadStats = cache(getPlayerStats);

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  // Names are for signed-in users only
  if (!(await getCurrentUser())) return { title: "Player" };
  const stats = await loadStats((await params).id);
  return { title: stats ? stats.name : "Player Not Found" };
}

export default async function PlayerPage({ params }: PageProps) {
  const { id } = await params;
  if (!(await getCurrentUser())) {
    redirect(`/login?redirect=${encodeURIComponent(`/players/${id}`)}`);
  }

  const stats = await loadStats(id);
  if (!stats) notFound();

  return (
    <div className="flex-1 min-w-0 min-h-screen bg-background">
      <SiteHeader breadcrumbs={[{ label: "Statistics", href: "/stats" }, { label: stats.name }]} />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="mb-6 break-words text-3xl font-bold text-foreground">{stats.name}</h1>
        <PlayerStatsView stats={stats} />
      </main>
    </div>
  );
}
