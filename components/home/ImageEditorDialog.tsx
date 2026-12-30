"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";

import { Badge } from "@/components/ui/badge";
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
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import type { GameData, GameListData } from "@/lib/game-data";
import { cn } from "@/lib/utils";

interface ImageEditorProps {
  game: GameListData;
  onClose: () => void;
  onSave: () => void;
}

export function ImageEditorDialog({ game, onClose, onSave }: ImageEditorProps) {
  const [selectedThumbnail, setSelectedThumbnail] = useState<string | null>(
    game.selectedThumbnail
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // The list doesn't carry the image arrays: fetch them for this one game
  const [availableImages, setAvailableImages] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await apiFetch<{ game: GameData }>(`/api/games/${game.id}`);
      setAvailableImages(data.game.availableImages);
    } catch (error) {
      setLoadError(error);
    }
  }, [game.id]);
  useEffect(() => {
    void (async () => load())();
  }, [load]);

  // Cover images for thumbnail selection (from versions=1 / official box art)
  const coverImages = [
    ...(game.image ? [game.image] : []),
    ...(availableImages ?? []),
  ].filter((img, index, self) => self.indexOf(img) === index);

  const handleThumbnailSelect = (url: string) => {
    setSelectedThumbnail(url === selectedThumbnail ? null : url);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/games/${game.id}/preferences`, {
        method: "PATCH",
        body: { selectedThumbnail },
      });
      onSave();
      onClose();
    } catch (error) {
      setError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent fullOnPhone className="sm:max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{game.name}</DialogTitle>
          <DialogDescription>
            Select thumbnail and component images
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="md:block md:flex-1 md:space-y-6 md:overflow-y-auto md:py-4">
          <ErrorNote error={loadError} fallback="Failed to load images" onRetry={() => void load()} />
          {availableImages === null && !loadError && (
            <p className="text-center text-sm text-muted-foreground">Loading images…</p>
          )}
          {coverImages.length === 0 && availableImages !== null ? (
            <div className="text-center py-12 text-muted-foreground">
              <p>No images available. Refresh this game&apos;s details first.</p>
            </div>
          ) : (
            <div>
              <h3 className="text-base font-semibold text-foreground mb-3">
                Cover Images
                <span className="text-muted-foreground font-normal ml-2 text-sm">
                  (Select as thumbnail)
                </span>
              </h3>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {coverImages.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => handleThumbnailSelect(img)}
                    aria-label={`Cover ${i + 1}`}
                    aria-pressed={selectedThumbnail === img}
                    className={cn(
                      "aspect-square rounded-lg overflow-hidden border-2 transition-all relative",
                      selectedThumbnail === img
                        ? "border-primary ring-2 ring-primary/50"
                        : img === game.image && !selectedThumbnail
                        ? "border-blue-500/50"
                        : "border-border hover:border-muted-foreground"
                    )}
                  >
                    <Image src={img} alt="" fill sizes="100px" className="object-cover" />
                    {selectedThumbnail === img && (
                      <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                        <Badge>THUMB</Badge>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </DialogBody>

        <ErrorNote error={error} fallback="Failed to save thumbnail" className="max-md:mx-4 max-md:mb-3" />

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
