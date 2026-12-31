import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pageWidth } from "@/lib/page-width";
import { cn } from "@/lib/utils";
import { getYearReview } from "@/lib/year-review";
import { PageHeader } from "@/components/PageHeader";
import { YearPicker } from "@/components/YearPicker";
import { ShareYear } from "@/components/year-review/ShareYear";
import { YearReviewView } from "@/components/year-review/YearReviewView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Year in review" };

export default async function YearReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const { year } = await searchParams;
  if (!(await getCurrentUser())) {
    const target = year ? `/stats/review?year=${encodeURIComponent(year)}` : "/stats/review";
    redirect(`/login?redirect=${encodeURIComponent(target)}`);
  }

  const { years, review } = await getYearReview(Number(year) || undefined);
  const back = { href: review ? `/stats?year=${review.year}` : "/stats", label: "Statistics" };

  return (
    <div className="flex-1 min-w-0 min-h-screen bg-background">
      <PageHeader title="Year in review" width="narrow" back={back}>
        {review && (
          <>
            <YearPicker years={years} selected={review.year} path="/stats/review" allTime={false} />
            <ShareYear
              year={review.year}
              plays={review.plays}
              games={review.games}
              order={review.order}
              people={review.people.top.map((p) => p.name)}
            />
          </>
        )}
      </PageHeader>
      <main className={cn(pageWidth("narrow"), "pt-2 pb-14 md:pt-4")}>
        {review ? (
          <YearReviewView review={review} />
        ) : (
          <div className="py-6">
            <h2 className="text-lg font-semibold">No year to look back on yet</h2>
            <p className="mt-1 text-muted-foreground">
              A year with plays appears here in December, and stays.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
