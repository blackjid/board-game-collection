"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Image from "next/image";
import {
  Search,
  Loader2,
  ImageIcon,
  Check,
  Plus,
  Dice6,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, normalizeForSearch } from "@/lib/utils";
import { ErrorNote } from "@/components/ErrorNote";
import { useResetOnOpen } from "@/lib/hooks";
import { apiFetch, explainBggError } from "@/lib/api-client";
import { BULK_GAME_LIMIT_MESSAGE, MAX_BULK_GAMES } from "@/lib/collection-requests";

// ============================================================================
// Types
// ============================================================================

export interface GameOption {
  id: string;
  name: string;
  yearPublished?: number | null;
  thumbnail?: string | null;
  image?: string | null;
  selectedThumbnail?: string | null;
  isExpansion?: boolean;
  previouslyOwned?: boolean;
}

export interface SelectedGame {
  id: string;
  name: string;
  yearPublished: number | null;
  thumbnail: string | null;
  isExpansion: boolean;
  isFromBgg: boolean; // True if selected from BGG search
}

interface BggSearchResult {
  id: string;
  name: string;
  yearPublished: number | null;
  thumbnail: string | null;
  isInMainCollection: boolean;
  isExpansion: boolean;
  designers?: string[];
}

/** The next page of a search, as the API gave it */
interface MoreResults {
  q: string;
  designer?: string;
  offset: number;
}

interface SearchResponse {
  results?: BggSearchResult[];
  more?: MoreResults | null;
}

/** "2014, Reiner Knizia": tells games with the same name apart */
const resultDetails = ({ yearPublished, designers = [] }: BggSearchResult) =>
  [yearPublished, designers.slice(0, 2).join(", ") + (designers.length > 2 ? " and more" : "")]
    .filter(Boolean)
    .join(", ");

interface GameSelectorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "single" | "multi";
  onSelect: (games: SelectedGame[]) => void;
  title?: string;
  description?: string;
  collectionGames?: GameOption[];
  existingGameIds?: Set<string>;
  /** What a game that cannot be chosen again says */
  existingLabel?: string;
  /** Single mode: found by the filter only, and badged */
  previousGames?: GameOption[];
  /** Only search BoardGameGeek: adding to the collection itself */
  bggOnly?: boolean;
  /** The button only leads to another step, which adds them */
  hasNextStep?: boolean;
  /** Selection to start from when the dialog opens (multi mode) */
  initialSelected?: SelectedGame[];
}

// ============================================================================
// Main Component
// ============================================================================

export function GameSelectorDialog({
  open,
  onOpenChange,
  mode,
  onSelect,
  title = "Select games",
  description = "Choose games from your collection or search BoardGameGeek.",
  collectionGames: providedGames,
  existingGameIds = new Set(),
  existingLabel = "In list",
  hasNextStep = false,
  initialSelected,
  previousGames = [],
  bggOnly = false,
}: GameSelectorDialogProps) {
  const [activeTab, setActiveTab] = useState<"collection" | "bgg">(bggOnly ? "bgg" : "collection");

  // Collection tab state
  const [fetchedGames, setFetchedGames] = useState<GameOption[]>([]);
  const collectionGames = providedGames ?? fetchedGames;
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [collectionFilter, setCollectionFilter] = useState("");
  // Keeps the whole game, so picks survive a new search or filter
  const [selected, setSelected] = useState<Map<string, SelectedGame>>(new Map());

  // BGG search tab state
  const [bggQuery, setBggQuery] = useState("");
  const [bggResults, setBggResults] = useState<BggSearchResult[]>([]);
  const [bggSearching, setBggSearching] = useState(false);
  // What the results are for: the box may already hold the next search
  const [searchedFor, setSearchedFor] = useState("");
  const [more, setMore] = useState<MoreResults | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  // Only the latest search may answer; aborting the others also stops the server
  const search = useRef(new AbortController());
  const [processingGameId, setProcessingGameId] = useState<string | null>(null);
  const [collectionError, setCollectionError] = useState<unknown>(null);
  const [searchError, setSearchError] = useState<unknown>(null);
  const [addError, setAddError] = useState<unknown>(null);

  const needsGames = !providedGames && !bggOnly;

  // Reset on open only: a parent re-render must not wipe the selection
  useResetOnOpen(open, null, () => {
    setActiveTab(bggOnly ? "bgg" : "collection");
    setSelected(new Map((initialSelected ?? []).map((g) => [g.id, g])));
    setCollectionFilter("");
    setBggQuery("");
    setBggResults([]);
    setBggSearching(false);
    setSearchedFor("");
    setMore(null);
    setLoadingMore(false);
    setMoreError(null);
    setSearchError(null);
    setAddError(null);
    if (needsGames) {
      setCollectionLoading(true);
      setCollectionError(null);
    }
  });

  // Fetch games from primary collection
  const fetchCollectionGames = useCallback(
    () =>
      apiFetch<{ games?: GameOption[] }>("/api/games?active=true")
        .then((data) => setFetchedGames(data.games || []))
        .catch(setCollectionError)
        .finally(() => setCollectionLoading(false)),
    []
  );

  // An answer to a search from before the dialog closed comes too late
  useEffect(() => {
    const latest = search;
    if (open) return () => latest.current.abort();
  }, [open]);

  // Fetch games on open if not provided
  useEffect(() => {
    if (open && needsGames) fetchCollectionGames();
  }, [open, needsGames, fetchCollectionGames]);

  // Filter collection games (accent-insensitive)
  const filteredCollectionGames = useMemo(() => {
    if (!collectionFilter.trim()) return collectionGames;
    const query = normalizeForSearch(collectionFilter);
    return [...collectionGames, ...previousGames].filter((game) =>
      normalizeForSearch(game.name).includes(query)
    );
  }, [collectionGames, previousGames, collectionFilter]);

  const toSelectedGame = (game: GameOption, isFromBgg: boolean): SelectedGame => ({
    id: game.id,
    name: game.name,
    yearPublished: game.yearPublished ?? null,
    thumbnail: game.selectedThumbnail || game.thumbnail || game.image || null,
    isExpansion: game.isExpansion ?? false,
    isFromBgg,
  });

  // Toggle game selection (multi mode only)
  const toggleSelection = (game: GameOption, isFromBgg = false) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (!next.delete(game.id)) {
        next.set(game.id, toSelectedGame(game, isFromBgg));
      }
      return next;
    });
  };

  // Handle game selection (single mode)
  const handleSingleSelect = (game: GameOption, isFromBgg = false) => {
    onSelect([toSelectedGame(game, isFromBgg)]);
    onOpenChange(false);
  };

  // Handle multi-select confirm
  const overSelectionLimit = selected.size > MAX_BULK_GAMES;
  const handleMultiSelectConfirm = () => {
    if (selected.size === 0 || overSelectionLimit) return;
    onSelect(Array.from(selected.values()));
    onOpenChange(false);
  };

  // Search BGG: each search starts from nothing
  const handleBggSearch = async () => {
    const query = bggQuery.trim();
    // Enter pressed again: the same search is on its way
    if (query.length < 2 || (bggSearching && query === searchedFor)) return;
    search.current.abort();
    const { signal } = (search.current = new AbortController());
    setBggSearching(true);
    setSearchedFor(query);
    setBggResults([]);
    setMore(null);
    setLoadingMore(false);
    setMoreError(null);
    setSearchError(null);
    setAddError(null);
    try {
      const data = await apiFetch<SearchResponse>(`/api/bgg/search?${new URLSearchParams({ q: query })}`, { signal });
      if (signal.aborted) return;
      setBggResults(data.results ?? []);
      setMore(data.more ?? null);
    } catch (error) {
      if (!signal.aborted) setSearchError(explainBggError(error));
    } finally {
      if (!signal.aborted) setBggSearching(false);
    }
  };

  const handleLoadMore = async () => {
    if (!more) return;
    const { signal } = search.current;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const { q, designer, offset } = more;
      const params = new URLSearchParams({ q, offset: String(offset), ...(designer && { designer }) });
      const data = await apiFetch<SearchResponse>(`/api/bgg/search?${params}`, { signal });
      if (signal.aborted) return;
      setBggResults((shown) => {
        const ids = new Set(shown.map((game) => game.id));
        return [...shown, ...(data.results ?? []).filter((game) => !ids.has(game.id))];
      });
      setMore(data.more ?? null);
    } catch (error) {
      if (!signal.aborted) setMoreError(explainBggError(error));
    } finally {
      if (!signal.aborted) setLoadingMore(false);
    }
  };

  // Handle BGG game selection
  const handleBggSelect = async (game: BggSearchResult) => {
    // Multi mode only marks the game: nothing is written until confirm
    if (mode === "multi") {
      toggleSelection(game, !collectionGames.some((g) => g.id === game.id));
      return;
    }

    // In single mode picking is confirming, so make sure the game exists
    setProcessingGameId(game.id);
    setAddError(null);
    try {
      // Ensure game exists in database
      const data = await apiFetch<{ game: GameOption }>("/api/games", {
        method: "POST",
        body: {
          gameId: game.id,
          name: game.name,
          yearPublished: game.yearPublished,
          isExpansion: game.isExpansion,
        },
      });
      handleSingleSelect(
        {
          id: data.game.id,
          name: data.game.name,
          yearPublished: data.game.yearPublished,
          thumbnail: data.game.thumbnail,
          isExpansion: data.game.isExpansion,
        },
        true
      );
    } catch (error) {
      setAddError(error);
    } finally {
      setProcessingGameId(null);
    }
  };

  // Check if a game is already in the existing set
  const isInExisting = useCallback(
    (gameId: string) => existingGameIds.has(gameId),
    [existingGameIds]
  );

  // Count of selectable games (not already in existing set)
  const selectableCount = filteredCollectionGames.filter(
    (g) => !isInExisting(g.id)
  ).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent fullOnPhone className="sm:max-w-3xl h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "collection" | "bgg")}
          className={cn("flex-1 flex flex-col min-h-0 max-md:px-4 max-md:pt-4", mode === "single" && "max-md:pb-4")}
        >
          {!bggOnly && (
            <TabsList className="w-full">
              <TabsTrigger value="collection" className="flex-1">
                From collection
              </TabsTrigger>
              <TabsTrigger value="bgg" className="flex-1">
                Search BGG
              </TabsTrigger>
            </TabsList>
          )}
          <ErrorNote error={addError} fallback="Failed to add game" className="mt-2" />

          {/* From Collection Tab */}
          <TabsContent value="collection" className="flex-1 flex flex-col min-h-0 mt-4">
            {/* Filter input */}
            <div className="relative mb-3 flex-shrink-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                placeholder="Filter collection..."
                value={collectionFilter}
                onChange={(e) => setCollectionFilter(e.target.value)}
                className="pl-10"
              />
            </div>

            {/* Games grid/list */}
            <ScrollArea className="flex-1 border rounded-lg min-h-0">
              {collectionLoading ? (
                <div className="flex items-center justify-center h-[300px]">
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </div>
              ) : collectionError ? (
                <ErrorNote
                  error={collectionError}
                  fallback="Failed to load your collection"
                  onRetry={() => {
                    setCollectionLoading(true);
                    setCollectionError(null);
                    void fetchCollectionGames();
                  }}
                  className="m-3"
                />
              ) : filteredCollectionGames.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                  <ImageIcon className="size-10 mb-2" />
                  <p className="text-sm">
                    {collectionFilter
                      ? "No games match your filter"
                      : "No games in collection"}
                  </p>
                </div>
              ) : mode === "multi" ? (
                // Multi-select mode: Grid with checkboxes
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 p-3">
                  {filteredCollectionGames.map((game) => {
                    const inExisting = isInExisting(game.id);
                    const isSelected = selected.has(game.id);
                    const thumbnail =
                      game.selectedThumbnail || game.thumbnail || game.image;

                    return (
                      <div
                        key={game.id}
                        role="button"
                        tabIndex={inExisting ? -1 : 0}
                        aria-disabled={inExisting}
                        onClick={() => !inExisting && toggleSelection(game)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (!inExisting) toggleSelection(game);
                          }
                        }}
                        className={cn(
                          "relative flex flex-col items-center p-2 rounded-lg border transition-colors text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                          inExisting
                            ? "cursor-not-allowed bg-muted text-muted-foreground"
                            : isSelected
                            ? "border-primary bg-primary/10"
                            : "hover:bg-muted/50 border-transparent"
                        )}
                      >
                        {/* Checkbox */}
                        <div className="absolute top-2 left-2 z-10">
                          {inExisting ? (
                            <div className="size-5 rounded bg-emerald-600 flex items-center justify-center">
                              <Check className="size-3 text-white" />
                            </div>
                          ) : (
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => toggleSelection(game)}
                              onClick={(e) => e.stopPropagation()}
                            />
                          )}
                        </div>

                        {/* Thumbnail */}
                        <div className={cn("w-16 h-16 rounded bg-muted overflow-hidden mb-2", inExisting && "opacity-50")}>
                          {thumbnail ? (
                            <Image
                              src={thumbnail}
                              alt=""
                              width={64}
                              height={64}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <ImageIcon className="size-6 text-muted-foreground" />
                            </div>
                          )}
                        </div>

                        {/* Name */}
                        <span className="text-xs font-medium text-center line-clamp-2 w-full">
                          {game.name}
                        </span>
                        {inExisting && <span className="text-xs">{existingLabel}</span>}
                        {game.isExpansion && (
                          <Badge variant="secondary" className="text-[9px] mt-1">
                            Exp
                          </Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                // Single-select mode: List with clickable rows
                <div className="space-y-1 p-2">
                  {filteredCollectionGames.map((game) => {
                    const thumbnail =
                      game.selectedThumbnail || game.thumbnail || game.image;

                    return (
                      <button
                        key={game.id}
                        onClick={() => handleSingleSelect(game)}
                        className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-muted transition-colors text-left"
                      >
                        <div className="relative w-10 h-10 rounded-md overflow-hidden bg-muted shrink-0">
                          {thumbnail ? (
                            <Image
                              src={thumbnail}
                              alt={game.name}
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                              <Dice6 className="size-4" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="font-medium truncate block">
                            {game.name}
                          </span>
                          {game.previouslyOwned && (
                            <Badge variant="outline" className="text-[10px] shrink-0 text-muted-foreground">
                              Previously owned
                            </Badge>
                          )}
                          {game.yearPublished && (
                            <span className="text-xs text-muted-foreground">
                              {game.yearPublished}
                            </span>
                          )}
                        </div>
                        {game.isExpansion && (
                          <Badge variant="secondary" className="text-[10px]">
                            Exp
                          </Badge>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </TabsContent>

          {/* Search BGG Tab */}
          <TabsContent value="bgg" className="flex-1 flex flex-col min-h-0 mt-4">
            {/* Search input */}
            <div className="flex gap-2 mb-3 flex-shrink-0">
              <Input
                placeholder="Name, or name and designer"
                aria-label="Search BoardGameGeek"
                value={bggQuery}
                maxLength={100}
                onChange={(e) => setBggQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleBggSearch()}
              />
              <Button
                type="button"
                onClick={handleBggSearch}
                aria-label="Search"
                disabled={bggQuery.trim().length < 2 || bggSearching}
              >
                {bggSearching ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Search className="size-4" />
                )}
              </Button>
            </div>

            <ErrorNote
              error={searchError}
              fallback="BoardGameGeek search failed"
              onRetry={() => void handleBggSearch()}
              className="mb-3"
            />

            {/* Results list */}
            <ScrollArea className="flex-1 border rounded-lg min-h-0">
              <div className="w-full">
                {bggResults.length === 0 && !more ? (
                  <div className="flex flex-col items-center justify-center h-[300px] px-6 text-center text-muted-foreground">
                    <Search className="size-10 mb-2" />
                    <p role="status" className="text-sm">
                      {bggSearching
                        ? `Searching for "${searchedFor}"...`
                        : searchedFor && !searchError
                          ? `No games found for "${searchedFor}". Check the spelling, or try fewer words.`
                          : "Search for games to add"}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                  {bggResults.map((game) => {
                    const inExisting = isInExisting(game.id);
                    const isProcessing = processingGameId === game.id;
                    const isSelected = selected.has(game.id);

                    // In single mode, make the entire row clickable
                    if (mode === "single") {
                      return (
                        <button
                          key={game.id}
                          type="button"
                          onClick={() => handleBggSelect(game)}
                          disabled={isProcessing}
                          className="w-full p-3 grid grid-cols-[48px_1fr_auto] items-center gap-3 hover:bg-muted transition-colors text-left disabled:opacity-50"
                        >
                          {/* Thumbnail */}
                          <div className="w-12 h-12 rounded bg-muted overflow-hidden">
                            {game.thumbnail ? (
                              <Image
                                src={game.thumbnail}
                                alt=""
                                width={48}
                                height={48}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <ImageIcon className="size-5 text-muted-foreground" />
                              </div>
                            )}
                          </div>

                          {/* Info */}
                          <div className="min-w-0 overflow-hidden">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm truncate">
                                {game.name}
                              </span>
                              {game.isExpansion && (
                                <Badge variant="secondary" className="text-[10px] shrink-0">
                                  Exp
                                </Badge>
                              )}
                              {game.isInMainCollection && (
                                <Badge variant="outline" className="text-[10px] shrink-0">
                                  Owned
                                </Badge>
                              )}
                            </div>
                            {resultDetails(game) && (
                              <span className="block truncate text-xs text-muted-foreground">
                                {resultDetails(game)}
                              </span>
                            )}
                          </div>

                          {/* Loading indicator */}
                          <div>
                            {isProcessing && (
                              <Loader2 className="size-4 animate-spin text-muted-foreground" />
                            )}
                          </div>
                        </button>
                      );
                    }

                    // Multi mode: clickable row with checkbox
                    return (
                      <div
                        key={game.id}
                        role="button"
                        tabIndex={inExisting ? -1 : 0}
                        aria-disabled={inExisting}
                        onClick={() => {
                          if (!inExisting && !isProcessing) {
                            handleBggSelect(game);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (!inExisting && !isProcessing) {
                              handleBggSelect(game);
                            }
                          }
                        }}
                        className={cn(
                          "p-3 grid grid-cols-[auto_48px_1fr] items-center gap-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          inExisting
                            ? "cursor-not-allowed text-muted-foreground"
                            : "cursor-pointer hover:bg-muted/50",
                          isSelected && "bg-primary/10"
                        )}
                      >
                        {/* Checkbox */}
                        <div>
                          {isProcessing ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : inExisting ? (
                            <div className="size-5 rounded bg-emerald-600 flex items-center justify-center">
                              <Check className="size-3 text-white" />
                            </div>
                          ) : (
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => handleBggSelect(game)}
                              onClick={(e) => e.stopPropagation()}
                            />
                          )}
                        </div>

                        {/* Thumbnail */}
                        <div className={cn("w-12 h-12 rounded bg-muted overflow-hidden", inExisting && "opacity-50")}>
                          {game.thumbnail ? (
                            <Image
                              src={game.thumbnail}
                              alt=""
                              width={48}
                              height={48}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <ImageIcon className="size-5 text-muted-foreground" />
                            </div>
                          )}
                        </div>

                        {/* Info */}
                        <div className="min-w-0 overflow-hidden">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm truncate">
                              {game.name}
                            </span>
                            {game.isExpansion && (
                              <Badge variant="secondary" className="text-[10px] shrink-0">
                                Exp
                              </Badge>
                            )}
                            {(inExisting || game.isInMainCollection) && (
                              <Badge variant="outline" className="text-[10px] shrink-0">
                                {inExisting ? existingLabel : "Owned"}
                              </Badge>
                            )}
                          </div>
                          {resultDetails(game) && (
                            <span className="block truncate text-xs text-muted-foreground">
                              {resultDetails(game)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {more && (
                    <div className="flex flex-col items-center gap-2 p-3">
                      {bggResults.length === 0 && (
                        <p role="status" className="text-center text-sm text-muted-foreground">
                          {/* The designer is our guess from the words typed */}
                          No game is called &quot;{searchedFor}&quot;. None of the first {more.offset} games named
                          &quot;{more.q}&quot; is by &quot;{more.designer}&quot;.
                        </p>
                      )}
                      <ErrorNote error={moreError} fallback="Failed to load more games" />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleLoadMore()}
                        disabled={loadingMore}
                        className="max-md:h-10"
                      >
                        {loadingMore && <Loader2 className="size-4 animate-spin" aria-hidden />}
                        {bggResults.length === 0 ? "Keep looking" : "Show more"}
                      </Button>
                    </div>
                  )}
                </div>
              )}
              </div>
            </ScrollArea>

            {/* Footer for single mode */}
            {mode === "single" && (
              <DialogFooter className="mt-3 pt-3 border-t flex-shrink-0 max-md:hidden!">
                <Button variant="ghost" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
              </DialogFooter>
            )}
          </TabsContent>
        </Tabs>

        {mode === "multi" && (
          <div className="flex-shrink-0 border-t pt-3 space-y-2 max-md:px-4 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {overSelectionLimit && (
              <p role="status" className="text-sm text-warning">
                {BULK_GAME_LIMIT_MESSAGE}. Deselect some games to continue.
              </p>
            )}
            {selected.size > 0 && (
              <ul
                aria-label="Selected games"
                // A phone on its side has no room for them beside the games
                className="max-md:scroll-row max-md:-mx-4 max-md:px-4 md:flex md:flex-wrap md:gap-1 md:max-h-20 md:overflow-y-auto max-md:[@media(max-height:500px)]:hidden"
              >
                {Array.from(selected.values()).map((game) => (
                  <li key={game.id}>
                    <Badge
                      variant="secondary"
                      className="hover:text-destructive max-md:h-10 max-md:gap-2 max-md:px-3.5 max-md:text-sm max-md:[&>svg]:size-4"
                      render={<button type="button" aria-label={`Remove ${game.name}`} onClick={() => toggleSelection(game)} />}
                    >
                      <span className="max-w-56 truncate">{game.name}</span>
                      <X />
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center justify-between">
              {/* On a phone the button has the count, and the X at the top cancels */}
              <span className="text-sm text-muted-foreground max-md:hidden">
                {selected.size > 0
                  ? `${selected.size} game${selected.size !== 1 ? "s" : ""} selected`
                  : activeTab === "bgg"
                  ? "Search and add games from BGG"
                  : `${selectableCount} game${selectableCount !== 1 ? "s" : ""} available`}
              </span>
              <div className="flex gap-2 max-md:flex-1">
                <Button variant="ghost" className="max-md:hidden" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={handleMultiSelectConfirm}
                  disabled={selected.size === 0 || overSelectionLimit}
                  className="max-md:h-12 max-md:flex-1 max-md:rounded-xl max-md:text-[15px]"
                >
                  {!hasNextStep && <Plus className="size-4 md:mr-2" />}
                  {hasNextStep
                    ? `Next${selected.size ? ` (${selected.size})` : ""}`
                    : selected.size === 0 ? "Add games" : `Add ${selected.size} game${selected.size !== 1 ? "s" : ""}`}
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
