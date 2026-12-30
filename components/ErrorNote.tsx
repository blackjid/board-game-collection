"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage, isSessionExpired, loginHref } from "@/lib/api-client";
import { cn } from "@/lib/utils";

interface ErrorNoteProps {
  /** An ApiError, or a message. Renders nothing when empty. */
  error: unknown;
  /** Text for errors that carry none of their own */
  fallback?: string;
  onRetry?: () => void;
  className?: string;
}

/** Inline error for dialogs, forms and failed loads */
export function ErrorNote({ error, fallback, onRetry, className }: ErrorNoteProps) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className={cn(
        "flex items-center gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm",
        className
      )}
    >
      <AlertTriangle className="size-4 shrink-0" />
      <span className="flex-1">
        {errorMessage(error, fallback)}
        {isSessionExpired(error) && (
          <>
            {" "}
            <a href={loginHref()} className="underline font-medium">
              Sign in
            </a>
          </>
        )}
      </span>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
