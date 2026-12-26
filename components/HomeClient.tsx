"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  Play,
  Search,
  X,
  LayoutGrid,
  List,
  Table2,
  LogIn,
  Printer,
  ExternalLink,
  Plus,
  MoreVertical,
  Pencil,
  Trash2,
  Loader2,
  FolderPlus,
  ChevronDown,
  Share2,
  Layers,
  User,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn, normalizeForSearch } from "@/lib/utils";

import { SiteHeader } from "@/components/SiteHeader";
import { GameTable, SortField, SortDirection } from "@/components/GameTable";
import { EditListDialog, DeleteListDialog, DuplicateListDialog, ShareListDialog } from "@/components/ListDialogs";
import { AddGamesToListDialog } from "@/components/AddGamesToListDialog";
import { EditContributorDialog } from "@/components/EditContributorDialog";
import { BulkEditContributorDialog } from "@/components/BulkEditContributorDialog";
import type { Contributor } from "@/components/ContributorSelector";
import { groupGamesByBaseGame, type GameGroup, type GameListData } from "@/lib/game-data";
import { saveUIPreference } from "@/lib/cookies";
import { useShareToken } from "@/components/ShareTokenProvider";
import { withShareToken } from "@/lib/share";
import { toast } from "sonner";
import { useConfirm } from "@/components/useConfirm";
import { ApiError, apiFetch, explainBggError, settleEach } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import { addToCollection, removeFromCollection } from "@/lib/collection-requests";
import { AddToListDialog } from "@/components/home/AddToListDialog";
import { CardGrid, RowList, type SharedRowProps } from "@/components/home/GameViews";
import { ImageEditorDialog } from "@/components/home/ImageEditorDialog";
import { Onboarding } from "@/components/home/Onboarding";
import { QueueBanner } from "@/components/home/QueueBanner";
import { useScrapeQueue } from "@/components/home/scrape-queue";
import { useStableCallback } from "@/lib/hooks";

type SortOption = "default" | "name" | "year" | "rating";
type ViewMode = "card" | "list" | "table";

interface CurrentUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
}

interface SelectedCollection {
  id: string;
  name: string;
  slug?: string | null;
  description: string | null;
  type: string;
  isPrimary: boolean;
  isPublic?: boolean;
  shareToken?: string | null;
  bggUsername: string | null;
  gameCount: number;
}

interface CollectionSummary {
  id: string;
  name: string;
  type: string;
  gameCount: number;
}

interface HomeClientProps {
  games: GameListData[];
  totalGames: number;
  collectionName: string | null;
  bggUsername: string | null;
  lastSyncedAt: string | null;
  currentUser: CurrentUser | null;
  selectedCollection: SelectedCollection | null;
  initialViewMode?: "card" | "list" | "table";
  initialCardSize?: number;
  isSharedView?: boolean;
}

function formatRelativeTime(dateString: string | null): string {
  if (!dateString) return "Never";

  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

// ============================================================================
// Main Component
// ============================================================================

export function HomeClient({
  games,
  totalGames,
  collectionName,
  bggUsername,
  lastSyncedAt,
  currentUser,
  selectedCollection,
  initialViewMode = "card",
  initialCardSize = 6,
  isSharedView = false,
}: HomeClientProps) {
  const router = useRouter();

  // UI preferences - initialize from server-provided values (no flash!)
  const [columns, setColumns] = useState(initialCardSize);
  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);

  // For automatic lists, default to "default" to preserve server-provided order (e.g., play count)
  const isAutomaticList = selectedCollection?.type === "automatic";
  const [sortBy, setSortBy] = useState<SortOption>("name");
  const [searchQuery, setSearchQuery] = useState("");

  // Grouped view state - shows expansions nested under base games
  const [isGroupedView, setIsGroupedView] = useState(false);

  // Set default sort for automatic lists on mount
  useEffect(() => {
    if (isAutomaticList) {
      setSortBy("default");
    }
  }, [isAutomaticList]);
  const [syncing, setSyncing] = useState(false);

  // Table sorting state
  const [tableSortField, setTableSortField] = useState<SortField>("name");
  const [tableSortDirection, setTableSortDirection] = useState<SortDirection>("asc");

  // Admin list management state
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [showAddGamesDialog, setShowAddGamesDialog] = useState(false);
  const [gameForContributorEdit, setGameForContributorEdit] = useState<GameListData | null>(null);
  const [showBulkContributorDialog, setShowBulkContributorDialog] = useState(false);

  // Bulk selection state
  const [selectedGameIds, setSelectedGameIds] = useState<Set<string>>(new Set());
  // A bulk request is running: no second run, no ticking under its feet
  const [bulkRunning, setBulkRunning] = useState(false);
  const bulkRunningRef = useRef(false);
  // Game awaiting confirmation before it is removed from the list


  // Admin game management state
  const [scrapingIds, setScrapingIds] = useState<Set<string>>(new Set());
  const [selectedGameForImages, setSelectedGameForImages] = useState<GameListData | null>(null);

  // Collections for "Add to List" feature
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [showAddToListDialog, setShowAddToListDialog] = useState(false);
  const [gameIdsToAddToList, setGameIdsToAddToList] = useState<string[]>([]);
  const [addingToList, setAddingToList] = useState(false);
  const [collectionsError, setCollectionsError] = useState<unknown>(null);
  const [addToListError, setAddToListError] = useState<unknown>(null);
  const [confirm, confirmDialog] = useConfirm();

  const isAdmin = currentUser?.role === "admin";
  const queue = useScrapeQueue(isAdmin);
  const fetchQueueStatus = queue.refresh;
  const queuedIds = useMemo(() => new Set(queue.queued.split(",")), [queue.queued]);
  const pendingIds = useMemo(() => new Set(queue.pending.split(",")), [queue.pending]);
  const isViewingList = selectedCollection && !selectedCollection.isPrimary && selectedCollection.type === "manual";

  // Manual collections only (for add to list)
  const manualCollections = collections.filter((c) => c.type === "manual");
  // A failed load keeps the menu entry: its dialog explains and retries
  const hasManualLists = manualCollections.length > 0 || !!collectionsError;

  // Determine the display title based on whether a collection is selected
  const displayTitle = selectedCollection
    ? selectedCollection.name
    : collectionName || (bggUsername ? `${bggUsername}'s` : "Board Game");

  const displayGameCount = selectedCollection ? games.length : totalGames;

  // Get the link for "Pick a Game" - use slug-based URL for lists
  const shareToken = useShareToken();
  const pickGameHref = selectedCollection?.slug
    ? withShareToken(`/pick/lists/${selectedCollection.slug}`, shareToken)
    : "/pick";

  const pickGameButton = (
    <Button asChild className="gap-2 shadow-lg shadow-primary/20">
      <Link href={pickGameHref}>
        <Play className="size-4" />
        <span className="hidden sm:inline">Pick a Game</span>
      </Link>
    </Button>
  );

  // Set of existing game IDs in this list (for AddGamesToListDialog)
  const existingGameIds = useMemo(
    () => new Set(games.map((g) => g.id)),
    [games]
  );

  // Build breadcrumbs
  const breadcrumbs = selectedCollection
    ? [{ label: selectedCollection.name }]
    : [{ label: `${displayTitle} Collection` }];

  // Fetch collections for "Add to List" feature
  const fetchCollections = useCallback(async () => {
    try {
      const data = await apiFetch<{ collections?: CollectionSummary[] }>("/api/collections");
      setCollections(data.collections || []);
      setCollectionsError(null);
    } catch (error) {
      setCollectionsError(error);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void (async () => fetchCollections())();
  }, [isAdmin, fetchCollections]);

  // Persist UI preferences to cookies when they change
  useEffect(() => {
    saveUIPreference("viewMode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    saveUIPreference("cardSize", columns);
  }, [columns]);

  const filteredAndSortedGames = useMemo(() => {
    let result = [...games];

    // Filter by search query (accent-insensitive)
    if (searchQuery.trim()) {
      const query = normalizeForSearch(searchQuery);
      result = result.filter(game =>
        normalizeForSearch(game.name).includes(query)
      );
    }

    // Sort based on view mode
    if (viewMode === "table") {
      return result.sort((a, b) => {
        const dir = tableSortDirection === "asc" ? 1 : -1;
        switch (tableSortField) {
          case "name":
            return a.name.localeCompare(b.name) * dir;
          case "year":
            if (a.yearPublished === null) return 1;
            if (b.yearPublished === null) return -1;
            return (a.yearPublished - b.yearPublished) * dir;
          case "rating":
            if (a.rating === null) return 1;
            if (b.rating === null) return -1;
            return (a.rating - b.rating) * dir;
          case "players":
            if (a.maxPlayers === null) return 1;
            if (b.maxPlayers === null) return -1;
            return (a.maxPlayers - b.maxPlayers) * dir;
          case "playtime":
            if (a.maxPlaytime === null) return 1;
            if (b.maxPlaytime === null) return -1;
            return (a.maxPlaytime - b.maxPlaytime) * dir;
          case "weight":
            if (a.weight === null) return 1;
            if (b.weight === null) return -1;
            return (a.weight - b.weight) * dir;
          case "rank":
            if (a.bggRank === null) return 1;
            if (b.bggRank === null) return -1;
            return (a.bggRank - b.bggRank) * dir;
          case "contributor":
            const aContrib = a.contributor?.displayName || "";
            const bContrib = b.contributor?.displayName || "";
            return aContrib.localeCompare(bContrib) * dir;
          case "inCollection":
            const aInColl = a.isInPrimaryCollection ? 1 : 0;
            const bInColl = b.isInPrimaryCollection ? 1 : 0;
            return (aInColl - bInColl) * dir;
          default:
            return 0;
        }
      });
    }

    // Standard sort for card/list views
    // "default" preserves the original order from the server (important for automatic lists)
    if (sortBy === "default") {
      return result;
    }

    return result.sort((a, b) => {
      switch (sortBy) {
        case "name":
          return a.name.localeCompare(b.name);
        case "year":
          if (a.yearPublished === null) return 1;
          if (b.yearPublished === null) return -1;
          return b.yearPublished - a.yearPublished;
        case "rating":
          if (a.rating === null) return 1;
          if (b.rating === null) return -1;
          return b.rating - a.rating;
        default:
          return 0;
      }
    });
  }, [games, sortBy, searchQuery, viewMode, tableSortField, tableSortDirection]);

  // Group games by base game for grouped view
  const groupedGames = useMemo((): GameGroup<GameListData>[] => {
    if (!isGroupedView) return [];
    return groupGamesByBaseGame(filteredAndSortedGames);
  }, [filteredAndSortedGames, isGroupedView]);

  // ============================================================================
  // Handlers
  // ============================================================================

  const handleQuickSync = async () => {
    setSyncing(true);
    const progress = toast.loading("Syncing with BoardGameGeek…");
    try {
      const result = await apiFetch<{ message: string }>("/api/collection/import", {
        method: "POST",
        body: { skipAutoScrape: false },
      });
      toast.success(result.message, { id: progress });
      router.refresh();
      // The sync may have queued scrapes: start following them
      await fetchQueueStatus();
    } catch (error) {
      toast.dismiss(progress);
      toastError(explainBggError(error), "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const handleTableSort = (field: SortField) => {
    if (tableSortField === field) {
      setTableSortDirection(tableSortDirection === "asc" ? "desc" : "asc");
    } else {
      setTableSortField(field);
      setTableSortDirection("asc");
    }
  };

  // Bulk selection handlers
  const toggleGameSelection = useCallback((gameId: string) => {
    if (bulkRunningRef.current) return;
    setSelectedGameIds((prev) => {
      const next = new Set(prev);
      if (next.has(gameId)) {
        next.delete(gameId);
      } else {
        next.add(gameId);
      }
      return next;
    });
  }, []);

  const toggleAllGames = useCallback(() => {
    if (selectedGameIds.size === filteredAndSortedGames.length) {
      setSelectedGameIds(new Set());
    } else {
      setSelectedGameIds(new Set(filteredAndSortedGames.map((g) => g.id)));
    }
  }, [filteredAndSortedGames, selectedGameIds.size]);

  const clearSelection = useCallback(() => {
    setSelectedGameIds(new Set());
  }, []);

  const listGamesRequest = (method: string, body: object) =>
    apiFetch(`/api/collections/${selectedCollection?.id}/games`, { method, body });

  /** Run over the selected games; what fails stays selected */
  const runBulk = async (ids: string[], run: (gameId: string) => Promise<unknown>) => {
    bulkRunningRef.current = true;
    setBulkRunning(true);
    const result = await settleEach(ids, run);
    setSelectedGameIds(new Set(result.failed));
    bulkRunningRef.current = false;
    setBulkRunning(false);
    return result;
  };

  // Remove selected games from list
  const handleRemoveSelected = async () => {
    if (!selectedCollection || selectedGameIds.size === 0) return;
    const ids = Array.from(selectedGameIds);
    const confirmed = await confirm({
      title: "Remove from list?",
      description: `${ids.length} game${ids.length !== 1 ? "s" : ""} will be removed from "${selectedCollection.name}". The games themselves are not deleted.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!confirmed) return;

    const { failed, error } = await runBulk(ids, (gameId) =>
      removeFromCollection(selectedCollection.id, gameId)
    );
    if (failed.length) toastError(error, `${failed.length} of ${ids.length} failed`);
    if (failed.length < ids.length) router.refresh();
  };

  // Remove single game from list
  const handleRemoveFromList = async (gameId: string) => {
    if (!selectedCollection) return;
    const name = games.find((g) => g.id === gameId)?.name;
    const confirmed = await confirm({
      title: "Remove from list?",
      description: `"${name}" will be removed from "${selectedCollection.name}". The game itself is not deleted.`,
      confirmLabel: "Remove",
    });
    if (!confirmed) return;
    try {
      await removeFromCollection(selectedCollection.id, gameId);
      setSelectedGameIds((prev) => new Set([...prev].filter((id) => id !== gameId)));
      router.refresh();
    } catch (error) {
      toastError(error, "Failed to remove game");
    }
  };

  // Update contributor for a game in a list. Errors show in the dialog.
  const handleUpdateContributor = async (contributor: Contributor | null) => {
    if (!selectedCollection || !gameForContributorEdit) return;
    await listGamesRequest("PATCH", {
      gameId: gameForContributorEdit.id,
      contributorId: contributor?.id ?? null,
    });
    router.refresh();
  };

  // Update contributors for multiple selected games
  const handleBulkUpdateContributor = async (contributor: Contributor | null) => {
    if (!selectedCollection || selectedGameIds.size === 0) return;
    const ids = Array.from(selectedGameIds);
    const { failed, error } = await runBulk(ids, (gameId) =>
      listGamesRequest("PATCH", { gameId, contributorId: contributor?.id ?? null })
    );
    if (failed.length < ids.length) router.refresh();
    if (failed.length) {
      // Keeps the dialog open, for a retry on what is still selected
      const { message, status } = error as ApiError;
      throw new ApiError(`${failed.length} of ${ids.length} failed: ${message}`, status);
    }
  };

  // Admin game management handlers
  const handleShowInCollection = async (game: GameListData) => {
    const primaryCollection = collections.find((c) => c.type === "bgg_sync");
    if (!primaryCollection && collectionsError) {
      toastError(collectionsError, "Failed to add game");
      fetchCollections();
      return;
    }
    try {
      if (primaryCollection) {
        await addToCollection(primaryCollection.id, { gameId: game.id });
      }
      router.refresh();
    } catch (error) {
      toastError(error, "Failed to add game");
    }
  };

  const scrape = (gameId: string) => apiFetch(`/api/games/${gameId}/scrape`, { method: "POST" });

  const handleScrape = async (gameId: string) => {
    setScrapingIds((prev) => new Set(prev).add(gameId));
    try {
      await scrape(gameId);
      await fetchQueueStatus();
    } catch (error) {
      toastError(error, "Failed to start scraping");
    } finally {
      setScrapingIds((prev) => {
        const next = new Set(prev);
        next.delete(gameId);
        return next;
      });
    }
  };

  const handleBulkScrape = async () => {
    const ids = Array.from(selectedGameIds);
    const { failed, error } = await runBulk(ids, scrape);
    if (failed.length) toastError(error, `${failed.length} of ${ids.length} failed`);
    await fetchQueueStatus();
  };

  const handleStopQueue = async () => {
    try {
      await apiFetch("/api/scrape-status", { method: "POST" });
      await fetchQueueStatus();
    } catch (error) {
      toastError(error, "Failed to stop scraping");
    }
  };

  // Add to list handlers
  const openAddToListDialog = (gameIds: string[]) => {
    setGameIdsToAddToList(gameIds);
    setAddToListError(null);
    setShowAddToListDialog(true);
  };

  const handleDialogAddToList = async (collectionId: string) => {
    setAddingToList(true);
    setAddToListError(null);
    const ids = gameIdsToAddToList;
    const { failed, error } = await settleEach(ids, (gameId) =>
      addToCollection(collectionId, { gameId })
    );
    // Whatever was added leaves the selection
    setSelectedGameIds(
      (prev) => new Set([...prev].filter((id) => !ids.includes(id) || failed.includes(id)))
    );
    if (failed.length) {
      const { message, status } = error as ApiError;
      setAddToListError(new ApiError(`${failed.length} of ${ids.length} failed: ${message}`, status));
      setGameIdsToAddToList(failed);
    } else {
      setShowAddToListDialog(false);
      setGameIdsToAddToList([]);
    }
    setAddingToList(false);
    // Refresh the game counts
    await fetchCollections();
  };

  // Rows are memoized: their callbacks must keep their identity
  const rowProps: SharedRowProps = {
    isAdmin,
    onSelect: toggleGameSelection,
    onToggleVisibility: useStableCallback(handleShowInCollection),
    onScrape: useStableCallback(handleScrape),
    onEditImages: setSelectedGameForImages,
    onAddToList: useStableCallback((id: string) => openAddToListDialog([id])),
    onRemoveFromList: useStableCallback(handleRemoveFromList),
    onEditContributor: setGameForContributorEdit,
    showRemoveFromList: !!isViewingList,
    hasManualLists,
    showContributorEdit: !!isViewingList,
  };

  // Selection state derived values
  const allSelected = selectedGameIds.size === filteredAndSortedGames.length && filteredAndSortedGames.length > 0;
  const someSelected = selectedGameIds.size > 0;

  // Header actions
  const headerActions = isSharedView ? (
    // Shared view: only picking and signing in
    <div className="flex items-center gap-2">
      {pickGameButton}
      <Button asChild variant="outline" size="sm" className="gap-2">
        <Link href="/login">
          <LogIn className="size-4" />
          <span className="hidden sm:inline">Sign In</span>
        </Link>
      </Button>
    </div>
  ) : (
    <div className="flex items-center gap-2">
      {/* Add Games Button - Admin only when viewing a list */}
      {isAdmin && isViewingList && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowAddGamesDialog(true)}
          className="gap-2"
        >
          <Plus className="size-4" />
          <span className="hidden sm:inline">Add Games</span>
        </Button>
      )}

      {/* Quick Sync - Admin only, not shown when viewing a collection */}
      {isAdmin && !selectedCollection && (
        <Button
          variant="outline"
          size="sm"
          onClick={handleQuickSync}
          disabled={syncing}
          className="gap-2"
          title="Sync collection"
        >
          <RefreshCw className={cn("size-4", syncing && "animate-spin")} />
          <span className="hidden sm:inline">{syncing ? "Syncing..." : "Sync"}</span>
        </Button>
      )}

      {pickGameButton}

      {/* List Actions Menu - Admin only when viewing a list */}
      {isAdmin && isViewingList && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-9">
              <MoreVertical className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setShowEditDialog(true)}>
              <Pencil className="size-4" />
              Edit List
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShowShareDialog(true)}>
              <Share2 className="size-4" />
              Share List
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShowDuplicateDialog(true)}>
              <FolderPlus className="size-4" />
              Duplicate List
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => setShowDeleteDialog(true)}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="size-4" />
              Delete List
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  return (
    <div className="flex-1 min-w-0 min-h-screen bg-background print:bg-white">
      {/* Site Header with breadcrumbs */}
      <SiteHeader
        breadcrumbs={breadcrumbs}
        actions={headerActions}
        showSidebarTrigger={!isSharedView}
      />

      {isAdmin && <QueueBanner queue={queue.store} onStop={handleStopQueue} />}

      {/* Content Header - Meta info and search */}
      <div className="bg-gradient-to-b from-card to-card/95 border-b border-border print:hidden px-4 sm:px-6 py-3 sm:py-4">
        <div className="max-w-7xl mx-auto lg:mx-0 lg:max-w-none">
          {/* Meta info and search on same row */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            {/* Meta info */}
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>
                {displayGameCount} game{displayGameCount !== 1 ? "s" : ""}
              </span>
              {!selectedCollection && lastSyncedAt && isAdmin && (
                <>
                  <span className="text-muted-foreground/50">•</span>
                  {/* Time and locale differ between server and browser */}
                  <span suppressHydrationWarning>Synced {formatRelativeTime(lastSyncedAt)}</span>
                </>
              )}
              {selectedCollection?.description && (
                <>
                  <span className="text-muted-foreground/50 hidden sm:inline">•</span>
                  <span className="hidden sm:inline truncate max-w-[200px]">
                    {selectedCollection.description}
                  </span>
                </>
              )}
            </div>

            {/* Search bar */}
            {games.length > 0 && (
              <div className="relative w-full sm:w-auto sm:min-w-[280px] sm:max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Search games..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10 pr-10"
                />
                {searchQuery && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-1 top-1/2 -translate-y-1/2 size-7"
                  >
                    <X className="size-4" />
                    <span className="sr-only">Clear search</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print:flex print:mb-3 print:border-b print:border-stone-300 print:pb-2 print:items-baseline print:justify-between">
        <h1 className="text-base font-bold text-stone-800">
          {displayTitle} {!selectedCollection && <span className="font-normal italic">Collection</span>}
        </h1>
        <p className="text-stone-500 text-[10px]">{displayGameCount} games</p>
      </div>

      {/* View Controls Bar - Compact strip */}
      {games.length > 0 && (
        <div className="bg-muted/30 border-b border-border py-2.5 px-4 sm:px-6 print:hidden">
          <div className="max-w-7xl mx-auto lg:mx-0 lg:max-w-none flex items-center justify-between">
            {/* Left: Selection controls and View toggle */}
            <div className="flex items-center gap-3 sm:gap-4">
              {/* Select All checkbox for admin */}
              {isAdmin && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={toggleAllGames}
                    aria-label="Select all games"
                    disabled={bulkRunning}
                  />
                  <span className="text-xs text-muted-foreground hidden sm:inline">
                    Select all
                  </span>
                </div>
              )}

              {/* Selection action bar */}
              {isAdmin && someSelected && (
                <>
                  <div className="h-4 w-px bg-border" />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="gap-2" disabled={bulkRunning}>
                        Actions ({selectedGameIds.size})
                        <ChevronDown className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem onClick={handleBulkScrape}>
                        <RefreshCw className="size-4" />
                        Scrape Selected
                      </DropdownMenuItem>
                      {hasManualLists && (
                        <DropdownMenuItem onClick={() => openAddToListDialog(Array.from(selectedGameIds))}>
                          <FolderPlus className="size-4" />
                          Add to List
                        </DropdownMenuItem>
                      )}
                      {isViewingList && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => setShowBulkContributorDialog(true)}>
                            <User className="size-4" />
                            Change Contributor
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={handleRemoveSelected}
                            disabled={bulkRunning}
                            className="text-destructive focus:text-destructive"
                          >
                            {bulkRunning ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Trash2 className="size-4" />
                            )}
                            Remove from List
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearSelection}
                    className="text-xs"
                  >
                    Clear
                  </Button>
                </>
              )}

              {/* Separator between selection and view controls */}
              {isAdmin && <div className="h-4 w-px bg-border hidden sm:block" />}

              {/* View Toggle */}
              <div className="flex items-center gap-0.5 bg-muted rounded-lg p-0.5">
                <Button
                  variant={viewMode === "card" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setViewMode("card")}
                  title="Card view"
                >
                  <LayoutGrid className="size-4" />
                  <span className="sr-only">Card view</span>
                </Button>
                <Button
                  variant={viewMode === "list" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setViewMode("list")}
                  title="List view"
                >
                  <List className="size-4" />
                  <span className="sr-only">List view</span>
                </Button>
                <Button
                  variant={viewMode === "table" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setViewMode("table")}
                  title="Table view"
                >
                  <Table2 className="size-4" />
                  <span className="sr-only">Table view</span>
                </Button>
              </div>

              {/* Grouped view toggle - only for card/list views */}
              {viewMode !== "table" && (
                <Button
                  variant={isGroupedView ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setIsGroupedView(!isGroupedView)}
                  title={isGroupedView ? "Show flat list" : "Group by base game"}
                  className="gap-1.5"
                >
                  <Layers className="size-4" />
                  <span className="hidden sm:inline text-xs">
                    {isGroupedView ? "Grouped" : "Group"}
                  </span>
                </Button>
              )}

              {/* Sort Dropdown - only for card/list views, hidden for automatic lists */}
              {viewMode !== "table" && !isAutomaticList && (
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground text-xs hidden sm:inline">Sort:</span>
                  <Select value={sortBy} onValueChange={(value) => setSortBy(value as SortOption)}>
                    <SelectTrigger size="sm" className="w-24">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="name">Name</SelectItem>
                      <SelectItem value="year">Year</SelectItem>
                      <SelectItem value="rating">Rating</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* Right: Size slider (card view only, desktop only) */}
            {viewMode === "card" && (
              <div className="hidden sm:flex items-center gap-2">
                <span className="text-muted-foreground text-xs">Size:</span>
                <input
                  id="card-size"
                  type="range"
                  min="3"
                  max="10"
                  value={columns}
                  onChange={(e) => setColumns(Number(e.target.value))}
                  className="w-24 accent-primary"
                />
                <span className="text-muted-foreground text-xs w-6 text-right">{columns}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Games Grid/List/Table */}
      <main className={cn(
        "max-w-7xl mx-auto lg:mx-0 lg:max-w-none print:px-0 print:py-0 print:max-w-none print:mx-0",
        viewMode === "table" ? "px-0 py-4" : "px-6 py-8"
      )}>
        {games.length === 0 && !selectedCollection ? (
          <Onboarding loggedIn={!!currentUser} bggUsername={bggUsername} />
        ) : games.length === 0 && selectedCollection ? (
          // Empty collection state
          <div className="text-center py-16">
            <div className="text-5xl mb-4">📦</div>
            <h2 className="text-xl font-bold text-foreground mb-2">This list is empty</h2>
            <p className="text-muted-foreground mb-4">
              Add games to &quot;{selectedCollection.name}&quot; to get started.
            </p>
            {isAdmin && isViewingList && (
              <Button onClick={() => setShowAddGamesDialog(true)} className="gap-2">
                <Plus className="size-4" />
                Add Games
              </Button>
            )}
          </div>
        ) : filteredAndSortedGames.length === 0 ? (
          // No search results
          <div className="text-center py-16">
            <div className="text-5xl mb-4">🔍</div>
            <h2 className="text-xl font-bold text-foreground mb-2">No games found</h2>
            <p className="text-muted-foreground mb-4">
              No games match &quot;{searchQuery}&quot;
            </p>
            <Button variant="link" onClick={() => setSearchQuery("")} className="text-primary">
              Clear search
            </Button>
          </div>
        ) : viewMode === "card" ? (
          <CardGrid
            games={filteredAndSortedGames}
            groups={isGroupedView ? groupedGames : null}
            columns={columns}
            isAdmin={isAdmin}
            selectedIds={selectedGameIds}
            onSelect={toggleGameSelection}
          />
        ) : viewMode === "list" ? (
          <RowList
            games={filteredAndSortedGames}
            groups={isGroupedView ? groupedGames : null}
            rowProps={rowProps}
            selectedIds={selectedGameIds}
            scrapingIds={scrapingIds}
            queuedIds={queuedIds}
            pendingIds={pendingIds}
          />
        ) : (
          // Table View - no container styling, full width
          <GameTable
              games={filteredAndSortedGames}
              isAdmin={isAdmin}
              selectedIds={selectedGameIds}
              onSelectGame={toggleGameSelection}
              sortField={tableSortField}
              sortDirection={tableSortDirection}
              onSort={handleTableSort}
              onToggleVisibility={handleShowInCollection}
              onScrape={handleScrape}
              onEditImages={setSelectedGameForImages}
              onAddToList={(id) => openAddToListDialog([id])}
              onRemoveFromList={handleRemoveFromList}
              onEditContributor={setGameForContributorEdit}
              scrapingIds={scrapingIds}
              queuedIds={queuedIds}
              showRemoveFromList={!!isViewingList}
              hasManualLists={hasManualLists}
              showInCollectionColumn={!!selectedCollection && !selectedCollection.isPrimary}
              showContributorEdit={!!isViewingList}
            />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-border py-6 px-6 print:hidden">
        <div className="max-w-7xl mx-auto lg:mx-0 lg:max-w-none flex flex-col items-center gap-4">
          <a
            href="https://boardgamegeek.com"
            target="_blank"
            rel="noopener noreferrer"
            className="group px-4 py-2 rounded-lg hover:bg-muted/50 transition-all"
          >
            {/* Light mode logo */}
            <Image
              src="/powered-by-bgg-rgb.svg"
              alt="Powered by BoardGameGeek"
              width={200}
              height={40}
              className="h-10 w-auto opacity-80 group-hover:opacity-100 transition-opacity dark:hidden"
            />
            {/* Dark mode logo */}
            <Image
              src="/powered-by-bgg.svg"
              alt="Powered by BoardGameGeek"
              width={200}
              height={40}
              className="h-10 w-auto opacity-80 group-hover:opacity-100 transition-opacity hidden dark:block"
            />
          </a>
          <div className="flex items-center gap-3 text-muted-foreground text-xs">
            {bggUsername && !selectedCollection && (
              <>
                <a
                  href={`https://boardgamegeek.com/collection/user/${bggUsername}`}
                  className="hover:text-primary transition-colors inline-flex items-center gap-1"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View on BGG
                  <ExternalLink className="size-3" />
                </a>
                <span>•</span>
              </>
            )}
            {games.length > 0 && (
              <button
                onClick={() => window.print()}
                className="hover:text-primary transition-colors inline-flex items-center gap-1"
              >
                <Printer className="size-3" />
                Print {selectedCollection ? "List" : "Collection"}
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Dialogs */}
      {selectedCollection && (
        <>
          <EditListDialog
            open={showEditDialog}
            onOpenChange={setShowEditDialog}
            list={{
              id: selectedCollection.id,
              name: selectedCollection.name,
              slug: selectedCollection.slug ?? null,
              description: selectedCollection.description,
            }}
          />
          <DuplicateListDialog
            open={showDuplicateDialog}
            onOpenChange={setShowDuplicateDialog}
            list={{
              id: selectedCollection.id,
              name: selectedCollection.name,
              slug: selectedCollection.slug ?? null,
              description: selectedCollection.description,
            }}
          />
          <ShareListDialog
            open={showShareDialog}
            onOpenChange={setShowShareDialog}
            list={{
              id: selectedCollection.id,
              name: selectedCollection.name,
              slug: selectedCollection.slug ?? null,
              description: selectedCollection.description,
              isPublic: selectedCollection.isPublic,
              shareToken: selectedCollection.shareToken,
            }}
            onUpdated={() => router.refresh()}
          />
          <DeleteListDialog
            open={showDeleteDialog}
            onOpenChange={setShowDeleteDialog}
            list={{
              id: selectedCollection.id,
              name: selectedCollection.name,
              slug: selectedCollection.slug ?? null,
              description: selectedCollection.description,
            }}
          />
          <AddGamesToListDialog
            open={showAddGamesDialog}
            onOpenChange={setShowAddGamesDialog}
            listId={selectedCollection.id}
            listName={selectedCollection.name}
            existingGameIds={existingGameIds}
            showContributor={!!isViewingList}
            onGamesAdded={() => router.refresh()}
          />
        </>
      )}

      {confirmDialog}

      {/* Image Editor Dialog */}
      {selectedGameForImages && (
        <ImageEditorDialog
          game={selectedGameForImages}
          onClose={() => setSelectedGameForImages(null)}
          onSave={() => router.refresh()}
        />
      )}

      {/* Edit Contributor Dialog */}
      {gameForContributorEdit && (
        <EditContributorDialog
          open={!!gameForContributorEdit}
          onOpenChange={(open) => !open && setGameForContributorEdit(null)}
          gameName={gameForContributorEdit.name}
          currentContributor={gameForContributorEdit.contributor ?? null}
          onSave={handleUpdateContributor}
        />
      )}

      {/* Bulk Edit Contributor Dialog */}
      {isViewingList && showBulkContributorDialog && (
        <BulkEditContributorDialog
          open={showBulkContributorDialog}
          onOpenChange={setShowBulkContributorDialog}
          gameCount={selectedGameIds.size}
          onSave={handleBulkUpdateContributor}
        />
      )}

      <AddToListDialog
        open={showAddToListDialog}
        onOpenChange={(open) => {
          setShowAddToListDialog(open);
          if (!open) setGameIdsToAddToList([]);
        }}
        gameCount={gameIdsToAddToList.length}
        lists={manualCollections}
        adding={addingToList}
        addError={addToListError}
        loadError={collectionsError}
        onRetryLoad={() => void fetchCollections()}
        onAdd={handleDialogAddToList}
      />
    </div>
  );
}
