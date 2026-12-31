"use client";

import { useEffect, useId, useState } from "react";
import { Share } from "lucide-react";
import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { counted } from "@/lib/utils";
import { drawYearPicture, PICTURE } from "@/lib/year-picture";
import { nameSome } from "@/lib/year-shelf";
import type { ReviewGame } from "@/lib/year-review";

interface ShareYearProps {
  year: number;
  plays: number;
  games: ReviewGame[];
  /** Ids of `games`, as they stand on the shelf */
  order: string[];
  people: string[];
}

/** Whether the device can pass a picture on by itself */
const canSend = (file: File) => !!navigator.canShare?.({ files: [file] });

/** A picture of the year. Names of people are in it only when asked for */
export function ShareYear({ year, plays, games, order, people }: ShareYearProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="outline"
        aria-label={`Share ${year}`}
        className="max-md:size-10 max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:shadow-none"
        onClick={() => setOpen(true)}
      >
        <Share aria-hidden />
        <span className="max-md:hidden">Share</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Share {year}</DialogTitle>
            <DialogDescription className="sr-only">A picture of the year to send</DialogDescription>
          </DialogHeader>
          {/* Its own component, so every opening starts without names */}
          <Picture {...{ year, plays, games, order, people }} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function Picture({ year, plays, games, order, people }: ShareYearProps) {
  const id = useId();
  const [names, setNames] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);

  const headline = `${counted(plays, "play")} of ${counted(games.length, "game")}`;
  const footer = names ? `With ${nameSome(people, 8)}` : games[0].count > 1 ? `Most played: ${games[0].name}` : "";

  // Drawn ahead: a phone only opens its share menu directly from the tap
  useEffect(() => {
    let current = true;
    let url: string | null = null;
    const byId = new Map(games.map((game) => [game.id, game]));
    drawYearPicture({ year, headline, footer, games: order.map((gameId) => byId.get(gameId)!) })
      .then((blob) => {
        if (!current) return;
        url = URL.createObjectURL(blob);
        setPicture({ file: new File([blob], `board-games-${year}.png`, { type: "image/png" }), url });
      })
      .catch((reason) => current && setError(reason));
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
      // Never send the picture of the choice before
      setPicture(null);
    };
  }, [year, headline, footer, games, order, attempt]);

  const send = async () => {
    if (!picture) return;
    try {
      await navigator.share({ files: [picture.file] });
    } catch (reason) {
      // Closing the share menu is not a failure
      if ((reason as Error)?.name !== "AbortError") setError(reason);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/stats/review?year=${year}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(new Error("The link could not be copied"));
    }
  };

  return (
    <>
      <div
        // Smaller on a low screen, so the buttons stay in sight
        className="mx-auto w-full max-w-[min(18rem,40svh)] shrink-0 rounded-xl border border-border bg-[#0c0a09]"
        style={{ aspectRatio: `${PICTURE.width} / ${PICTURE.height}` }}
      >
        {picture && (
          // eslint-disable-next-line @next/next/no-img-element -- made on this device
          <img src={picture.url} alt={`Our ${year} in board games: ${headline}. ${footer}`} className="size-full rounded-[inherit]" />
        )}
      </div>
      {error !== null && (
        <ErrorNote
          error={error}
          onRetry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {people.length > 0 && (
        <div className="flex min-h-11 items-center justify-between gap-4">
          <div>
            <Label htmlFor={id}>Show names</Label>
            <p id={`${id}-help`} className="mt-1 text-sm text-muted-foreground">
              Who was at the table
            </p>
          </div>
          <Switch id={id} aria-describedby={`${id}-help`} checked={names} onCheckedChange={setNames} />
        </div>
      )}
      <p className="text-sm text-muted-foreground">The link opens only for people who can sign in here.</p>
      <DialogFooter>
        <Button variant="outline" onClick={copyLink}>
          <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
        </Button>
        {picture && !canSend(picture.file) ? (
          <Button render={<a href={picture.url} download={picture.file.name} />}>
            Download picture
          </Button>
        ) : (
          <Button disabled={!picture} onClick={send}>
            Send picture
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
