"use client";

import { useEffect } from "react";
import { format } from "date-fns";

import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { setOfflineCopy, updateOfflineCopy, useOfflineCopy } from "@/lib/offline-copy";
import { toastError } from "@/lib/toast-error";

const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

/** Switch to keep the whole collection on this device, and how that is going */
export function OfflineCopyCard({ userId }: { userId: string }) {
  const { on, copy, progress, error } = useOfflineCopy(userId);

  useEffect(() => {
    void updateOfflineCopy(userId);
  }, [userId]);

  const toggle = (next: boolean) =>
    setOfflineCopy(userId, next).catch((e) =>
      toastError(e, next ? "Could not save the collection" : "Could not remove the saved collection")
    );

  const status = progress?.total
    ? `Saving ${progress.done} of ${progress.total}`
    : copy?.savedAt
      ? `${copy.games} games, ${megabytes(copy.size)}. Updated ${format(copy.savedAt, "d MMM, HH:mm")}.`
      : error
        ? "Not everything is saved yet."
        : "Getting ready...";

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Offline</h2>
        </CardTitle>
        <CardDescription>
          Every game, cover and list on this device, to use without a connection. It stays up to date
          by itself when you open the app.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex min-h-10 items-center justify-between gap-4">
          <Label htmlFor="offline-copy">Keep the collection on this device</Label>
          <Switch id="offline-copy" checked={on} onCheckedChange={toggle} />
        </div>
        {on && (
          <>
            {!!progress?.total && (
              <progress
                aria-label="Saving the collection"
                value={progress.done}
                max={progress.total}
                className="block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
              />
            )}
            <ErrorNote error={error} />
            <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-sm tabular-nums text-muted-foreground">
                {status}
                {!progress && !!copy?.missing && ` ${copy.missing} could not be saved.`}
              </p>
              {!progress && (copy || !!error) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="max-md:h-10"
                  onClick={() => void updateOfflineCopy(userId, { force: !!copy?.savedAt })}
                >
                  {copy?.savedAt ? "Update now" : "Try again"}
                </Button>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
