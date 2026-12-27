import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pageWidth } from "@/lib/page-width";
import { getPlayerStats } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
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
      <PageHeader title={stats.name} back={{ href: "/stats", label: "Statistics" }} width="capped" />
      <main className={cn(pageWidth("capped"), "pt-4 pb-14")}>
        <PlayerStatsView stats={stats} />
      </main>
    </div>
  );
}
