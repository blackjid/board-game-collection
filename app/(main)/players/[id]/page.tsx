import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getPlayerStats } from "@/lib/stats";
import { SiteHeader } from "@/components/SiteHeader";
import { PlayerStatsView } from "@/components/PlayerStatsView";

export const dynamic = "force-dynamic";

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) redirect("/login");

  const { id } = await params;
  const stats = await getPlayerStats(id);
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
