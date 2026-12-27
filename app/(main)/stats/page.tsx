import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getStats } from "@/lib/stats";
import { SiteHeader } from "@/components/SiteHeader";
import { StatsView } from "@/components/StatsView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Statistics" };

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const { year } = await searchParams;
  if (!(await getCurrentUser())) {
    const target = year ? `/stats?year=${encodeURIComponent(year)}` : "/stats";
    redirect(`/login?redirect=${encodeURIComponent(target)}`);
  }

  const stats = await getStats(Number(year) || undefined);

  return (
    <div className="flex-1 min-w-0 min-h-screen bg-background">
      <SiteHeader />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="mb-6 text-3xl font-bold text-foreground">Statistics</h1>
        <StatsView stats={stats} />
      </main>
    </div>
  );
}
