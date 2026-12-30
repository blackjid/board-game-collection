import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ErrorNote";

interface LoadMoreProps {
  shown: number;
  total: number;
  /** Plural, e.g. "plays" */
  noun: string;
  hasMore: boolean;
  loading: boolean;
  error?: unknown;
  onLoadMore: () => void;
}

/** "Showing 100 of 240 plays" with a button for the next page; nothing once all are there */
export function LoadMore({ shown, total, noun, hasMore, loading, error, onLoadMore }: LoadMoreProps) {
  if (!hasMore && !error) return null;
  return (
    <div className="pt-4 flex flex-col items-center gap-2 text-sm text-muted-foreground">
      <span>
        Showing {shown} of {total} {noun}
      </span>
      <ErrorNote error={error} fallback={`Failed to load more ${noun}`} />
      {hasMore && (
        <Button variant="outline" size="sm" onClick={onLoadMore} disabled={loading}>
          {loading && <Loader2 className="size-4 animate-spin" />}
          Load more
        </Button>
      )}
    </div>
  );
}
