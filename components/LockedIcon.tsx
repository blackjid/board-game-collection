import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";

/** Beside a locked list's name */
export function LockedIcon({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Locked" title="Locked: unlock it to add or remove games">
      <Lock className={cn("size-3.5", className)} />
    </span>
  );
}
