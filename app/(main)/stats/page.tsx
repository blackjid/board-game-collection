import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getStats } from "@/lib/stats";
import { reviewYears } from "@/lib/year-review";
import { pageWidth } from "@/lib/page-width";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { ReviewLink } from "@/components/year-review/ReviewLink";
import { StatsView } from "@/components/StatsView";
import { YearPicker } from "@/components/YearPicker";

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

  const stats = await getStats(year === "all" ? "all" : Number(year) || undefined);

  const { recap } = stats;
  const reviewed = recap && recap.year !== "all" ? reviewYears([recap.year])[0] : undefined;

  return (
    <div className="flex-1 min-w-0 min-h-screen bg-background">
      <PageHeader title="Statistics" width="capped">
        {stats.recap && <YearPicker years={stats.years} selected={stats.recap.year} />}
      </PageHeader>
      <main className={cn(pageWidth("capped"), "pt-4 pb-14")}>
        {reviewed && <ReviewLink year={reviewed} games={recap!.mostPlayed} />}
        <StatsView stats={stats} />
      </main>
    </div>
  );
}
