"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, NotebookPen } from "lucide-react";
import { toast } from "sonner";

import { LogPlayDialog } from "@/components/LogPlayDialog";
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={logged}
        title={compact ? label : undefined}
        aria-label={compact ? `${label}: ${game.name}` : undefined}
        className={cn(
          "flex items-center justify-center gap-2 rounded-full font-bold transition-colors disabled:opacity-60",
          compact
            ? "w-9 h-9 shrink-0 bg-white/10 text-stone-300 hover:bg-white/20"
            : "px-6 py-3 bg-amber-500 text-black enabled:hover:bg-amber-400",
          className
        )}
      >
        <Icon className={compact ? "size-4" : "size-5"} />
        {!compact && label}
      </button>
      <LogPlayDialog
        open={open}
        onOpenChange={setOpen}
        gameId={game.id}
        gameName={game.name}
        sessionCode={sessionCode}
        availableExpansions={expansions}
        onPlayLogged={() => {
          setLoggedId(game.id);
          toast.success("Play logged");
          router.refresh(); // play counts and lists around the picker
        }}
      />
    </>
  );
}
