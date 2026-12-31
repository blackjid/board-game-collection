"use client";

import { useRef, useState } from "react";
import { ExternalLink, FileCheck, FileUp } from "lucide-react";

import { ErrorNote } from "@/components/ErrorNote";
import { GameCover } from "@/components/rulebooks/GameCover";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { MAX_PDF_MB, type GameRulebooks } from "@/lib/rulebook-types";
import { cn, onFormSubmit } from "@/lib/utils";

function Place({ href, title, help }: { href: string; title: string; help: string }) {
  return (
    <li>
      <a href={href} target="_blank" rel="noopener noreferrer" className="group flex min-h-14 items-center gap-3 rounded-md py-2">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] group-hover:text-muted-foreground">{title}</span>
          <span className="block text-[13px] text-muted-foreground">{help}</span>
        </span>
        <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </li>
  );
}

/** A PDF, or a link to one. Render it only while open */
export function AddRulebookDialog({
  game,
  onClose,
  onAdded,
}: {
  game: GameRulebooks["game"];
  onClose: () => void;
  onAdded: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [over, setOver] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const choose = (chosen: File | undefined) => {
    if (!chosen || adding) return;
    setError(null);
    if (chosen.size > MAX_PDF_MB * 1024 * 1024) {
      setError(`This PDF is larger than ${MAX_PDF_MB} MB.`);
      return;
    }
    setFile(chosen);
    setUrl("");
  };

  const add = async () => {
    if (!file && !url.trim()) return;
    setAdding(true);
    setError(null);
    try {
      if (file) {
        const query = new URLSearchParams({ game: game.id, name: file.name });
        await apiFetch(`/api/rulebooks?${query}`, { method: "POST", file });
      } else {
        await apiFetch("/api/rulebooks", { method: "POST", body: { gameId: game.id, url } });
      }
      onAdded();
      onClose();
    } catch (e) {
      setError(e);
      setAdding(false);
    }
  };

  const Icon = file ? FileCheck : FileUp;
  return (
    <Dialog open onOpenChange={(open) => !open && !adding && onClose()}>
      <DialogContent fullOnPhone className="wrap-anywhere sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add rulebook</DialogTitle>
          <DialogDescription className="sr-only">For {game.name}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(add)} className="grid min-w-0 gap-4">
          <DialogBody>
            <div className="flex items-center gap-3.5 text-[15px] font-medium">
              <GameCover image={game.image} />
              {game.name}
            </div>

            <input
              ref={input}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              data-testid="pdf"
              onChange={(e) => {
                choose(e.target.files?.[0]);
                // The same file can be chosen again
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={adding}
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                choose(e.dataTransfer.files[0]);
              }}
              className={cn(
                "flex min-h-28 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-input px-4 py-3 text-center outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60",
                over && "bg-muted"
              )}
            >
              <Icon className="size-5" aria-hidden />
              <span className="line-clamp-2 text-[15px] font-medium">{file ? file.name : "Choose a PDF"}</span>
              <span className="text-[13px] text-muted-foreground">{file ? "Choose another" : `Up to ${MAX_PDF_MB} MB`}</span>
            </button>

            <div className="space-y-1.5">
              <Label htmlFor="rulebook-link">Or paste a link to the PDF</Label>
              <Input
                id="rulebook-link"
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="https://"
                maxLength={2000}
                value={url}
                disabled={adding}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setFile(null);
                }}
              />
            </div>

            <div>
              <h3 className="border-b pb-2 text-sm font-medium">Where to look</h3>
              <ul className="divide-y">
                <Place
                  href={`https://duckduckgo.com/?q=${encodeURIComponent(`${game.name} board game rulebook pdf`)}`}
                  title="Search the web"
                  help="The publisher’s own site is best"
                />
                <Place
                  href={`https://boardgamegeek.com/boardgame/${encodeURIComponent(game.id)}/rulebook/files`}
                  title="BoardGameGeek"
                  help="You may need to sign in there"
                />
              </ul>
            </div>

            {adding && (
              <p role="status" className="text-sm text-muted-foreground">
                Reading the PDF. This can take a minute.
              </p>
            )}
            <ErrorNote error={error} fallback="Failed to add the rulebook" />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={adding} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={adding || (!file && !url.trim())}>
              {adding ? "Adding..." : "Add rulebook"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
