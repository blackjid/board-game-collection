import { ErrorNote } from "@/components/ErrorNote";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/** Why a question did not go out. A limit is nothing broken: it is said calmly */
export function AskError({ error, className }: { error: unknown; className?: string }) {
  if (error instanceof ApiError && error.status === 429) {
    return (
      <p role="alert" className={cn("text-[15px] text-muted-foreground", className)}>
        {error.message}
      </p>
    );
  }
  return <ErrorNote error={error} fallback="Your question was not sent" className={className} />;
}
