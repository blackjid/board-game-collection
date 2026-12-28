"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, NotebookPen } from "lucide-react";
import { toast } from "sonner";

import { LogPlayDialog } from "@/components/LogPlayDialog";
import { Button } from "@/components/ui/button";
import { useExpansions } from "@/lib/use-expansions";
import { cn } from "@/lib/utils";

/**
 * Log a play of a picked game. Render it for signed-in users only: see
 * useSignedIn.
 */
export function LogThisPlay({
  game,
  sessionCode,
  logged: alreadyLogged = false,
  compact = false,
  className,
}: {
  game: { id: string; name: string };
  sessionCode?: string;
  logged?: boolean;
  /** Icon only */
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loggedId, setLoggedId] = useState<string>();
  const logged = alreadyLogged || loggedId === game.id;
  const expansions = useExpansions(open ? game.id : null);
  const router = useRouter();

  const label = logged ? "Play logged" : "Log this play";
  const Icon = logged ? Check : NotebookPen;

  return (
    <>
      <Button
        variant={compact ? "outline" : "default"}
        size={compact ? "icon-lg" : "default"}
        onClick={() => setOpen(true)}
        disabled={logged}
        title={compact ? label : undefined}
        aria-label={compact ? `${label}: ${game.name}` : undefined}
        className={cn(compact && "rounded-full", className)}
      >
        <Icon />
        {!compact && label}
      </Button>
      <LogPlayDialog
        open={open}
        onOpenChange={setOpen}
        gameId={game.id}
        gameName={game.name}
        sessionCode={sessionCode}
        availableExpansions={expansions}
        onPlayWaiting={() => setLoggedId(game.id)}
        onPlayLogged={() => {
          setLoggedId(game.id);
          toast.success("Play logged");
          router.refresh(); // play counts and lists around the picker
        }}
      />
    </>
  );
}
