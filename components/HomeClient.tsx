"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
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
  Plus,
  MoreVertical,
  Pencil,
  Trash2,
  FolderPlus,
  Share2,
  Layers,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { NO_FILTERS, filterGames, sortGames } from "@/lib/list-view";

import { SiteHeader } from "@/components/SiteHeader";
import { GameTable, type SortField } from "@/components/GameTable";
import { ContributorDialog } from "@/components/ContributorDialog";
import type { Contributor } from "@/components/ContributorSelector";
import { groupGamesByBaseGame, type GameGroup, type GameListData } from "@/lib/game-data";
import { saveUIPreference } from "@/lib/cookies";
import { useShareToken } from "@/components/ShareTokenProvider";
import { withShareToken } from "@/lib/share";
import { toast } from "sonner";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch, explainBggError, settleEach } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import { updateListGames } from "@/lib/collection-requests";
import { AddGamesToListDialog } from "@/components/AddGamesToListDialog";
import { RemoveFromCollectionDialog } from "@/components/RemoveFromCollectionDialog";
import { canManageCollection } from "@/lib/roles";
import { AddToListDialog } from "@/components/home/AddToListDialog";
import { HomeFooter } from "@/components/home/HomeFooter";
import { ListManagementDialogs, type ListDialog } from "@/components/home/ListManagementDialogs";
import { SelectionBar } from "@/components/home/SelectionBar";
import { CardGrid, RowList, type SharedRowProps } from "@/components/home/GameViews";
import { ImageEditorDialog } from "@/components/home/ImageEditorDialog";
import { Onboarding } from "@/components/home/Onboarding";
import { QueueBanner } from "@/components/home/QueueBanner";
import { useScrapeQueue } from "@/components/home/scrape-queue";
import { useStableCallback } from "@/lib/hooks";
import { FilterSheet, FilterSummary, activeFilters, unknownNote } from "@/components/home/Filters";
import { SortControl } from "@/components/home/SortControl";
import { useListView } from "@/components/home/useListView";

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
  autoRuleType?: string | null;
  autoRuleConfig?: string | null;
  bggUsername: string | null;
  gameCount: number;
}

interface CollectionSummary {
  id: string;
  name: string;
  type: string;
  isPrimary: boolean;
  gameCount: number;
}

interface HomeClientProps {
  games: GameListData[];
  /** Home page, signed in: listed by the "Previously owned" filter instead */
  previousGames?: GameListData[];
  totalGames: number;
  collectionName: string | null;
  /** Home page, for those who may edit it: the main collection */
  primaryId?: string | null;
  bggUsername: string | null;
  lastSyncedAt: string | null;
  currentUser: CurrentUser | null;
  selectedCollection: SelectedCollection | null;
  initialViewMode?: "card" | "list" | "table";
  initialCardSize?: number;
  isSharedView?: boolean;
  /** Why the visitor was sent here */
  notice?: string;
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
  games: ownedGames,
  previousGames = [],
  totalGames,
  collectionName,
  primaryId = null,
  bggUsername,
  lastSyncedAt,
  currentUser,
  selectedCollection,
  initialViewMode = "card",
  initialCardSize = 6,
  isSharedView = false,
  notice,
}: HomeClientProps) {
  const router = useRouter();

  // UI preferences - initialize from server-provided values (no flash!)
  const [columns, setColumns] = useState(initialCardSize);
  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);

  // Search, filters, sort and grouping live in the URL
  const isAutomaticList = selectedCollection?.type === "automatic";
  const canSeePlays = !!currentUser;
  const canFilterPrevious = previousGames.length > 0;
  const viewOptions = { canSeePlays, isAutomatic: isAutomaticList, canFilterPrevious };
  const { view, update, setQuery } = useListView(viewOptions);
  const [syncing, setSyncing] = useState(false);
  // Everything below lists, counts and selects within this
  const games = view.previous ? previousGames : ownedGames;
  const displayGameCount = selectedCollection || view.previous ? games.length : totalGames;
  // The controls stay when all that is left was once owned
  const hasGames = games.length > 0 || canFilterPrevious;

  // Admin list management state
  const [listDialog, setListDialog] = useState<ListDialog | null>(null);
  const [removing, setRemoving] = useState<GameListData | null>(null);
  // Whose contributor is being changed: one game, or the selected ones
  const [contributorFor, setContributorFor] = useState<GameListData | "selection" | null>(null);

  // Bulk selection state
  const [selectedGameIds, setSelectedGameIds] = useState<Set<string>>(new Set());
  // A bulk request is running: no second run, no ticking under its feet
  const [bulkRunning, setBulkRunning] = useState(false);
  const bulkRunningRef = useRef(false);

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

  // Syncing with BoardGameGeek is for admins; the rest for managers too
  const isAdmin = currentUser?.role === "admin";
  const canManage = canManageCollection(currentUser);
  const queue = useScrapeQueue(canManage);
  const fetchQueueStatus = queue.refresh;
  const queuedIds = useMemo(() => new Set(queue.queued.split(",")), [queue.queued]);
  const pendingIds = useMemo(() => new Set(queue.pending.split(",")), [queue.pending]);
  const isViewingList = selectedCollection && !selectedCollection.isPrimary && selectedCollection.type === "manual";
  // Its games come from a rule, but it is edited, shared and deleted alike
  const canManageList = !!isViewingList || isAutomaticList;

  // Manual collections only (for add to list)
  const manualCollections = collections.filter((c) => c.type === "manual" && !c.isPrimary);
  // A failed load keeps the menu entry: its dialog explains and retries
  const hasManualLists = manualCollections.length > 0 || !!collectionsError;

  // Determine the display title based on whether a collection is selected
  const displayTitle = selectedCollection
    ? selectedCollection.name
    : collectionName || (bggUsername ? `${bggUsername}'s` : "Board Game");

  // Get the link for "Pick a Game" - use slug-based URL for lists
  const shareToken = useShareToken();
  const pickGameHref = selectedCollection?.slug
    ? withShareToken(`/pick/lists/${selectedCollection.slug}`, shareToken)
    : "/pick";

  const pickGameButton = (
    <Button className="gap-2 shadow-lg shadow-primary/20" render={<Link href={pickGameHref} />}>
        <Play className="size-4" />
        <span className="sr-only sm:not-sr-only">Pick a Game</span>
      </Button>
  );

  // Set of existing game IDs in this list (for AddGamesToListDialog)
  const existingGameIds = useMemo(
    () => new Set(ownedGames.map((g) => g.id)),
    [ownedGames]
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
    if (canManage) void (async () => fetchCollections())();
  }, [canManage, fetchCollections]);

  // Persist UI preferences to cookies when they change
  useEffect(() => {
    saveUIPreference("viewMode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    saveUIPreference("cardSize", columns);
  }, [columns]);

  const { matches, unknown } = useMemo(() => filterGames(games, view), [games, view]);
  const filteredAndSortedGames = useMemo(
    () => sortGames(matches, view.sort, view.dir),
    [matches, view.sort, view.dir]
  );
  const filterCount = activeFilters(view).length;
  const isNarrowed = filterCount > 0 || view.q.trim() !== "";
  const clearAll = () => update({ ...NO_FILTERS, q: "" });

  // Group games by base game for grouped view, in the order of the sort
  const groupedGames = useMemo((): GameGroup<GameListData>[] => {
    if (!view.grouped) return [];
    const position = new Map(filteredAndSortedGames.map((g, i) => [g.id, i]));
    return groupGamesByBaseGame(filteredAndSortedGames, games).sort(
      (a, b) => position.get(a.baseGame.id)! - position.get(b.baseGame.id)!
    );
  }, [filteredAndSortedGames, games, view.grouped]);

  // Bulk actions reach only the selected games the filters leave on screen
  const actionIds = filteredAndSortedGames.filter((g) => selectedGameIds.has(g.id)).map((g) => g.id);
  // A selected game may have left the list since (removed elsewhere, then refreshed)
  const hiddenSelected =
    games.filter((g) => selectedGameIds.has(g.id)).length - actionIds.length;

  // ============================================================================
  // Handlers
  // ============================================================================

  const handleQuickSync = async () => {
    setSyncing(true);
    const progress = toast.loading("Syncing with BoardGameGeek…");
    try {
      const result = await apiFetch<{ message: string; held?: number }>("/api/collection/import", {
        method: "POST",
        body: { skipAutoScrape: false },
      });
      (result.held ? toast.warning : toast.success)(result.message, { id: progress });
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
    const dir = view.sort === field && view.dir === "asc" ? "desc" : "asc";
    update({ sort: field, dir });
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

  const toggleAllGames = () => {
    const all = actionIds.length === filteredAndSortedGames.length;
    setSelectedGameIds((prev) => {
      const next = new Set(prev);
      filteredAndSortedGames.forEach((g) => (all ? next.delete(g.id) : next.add(g.id)));
      return next;
    });
  };

  const clearSelection = useCallback(() => {
    setSelectedGameIds(new Set());
  }, []);

  const deselect = (ids: string[]) =>
    setSelectedGameIds((prev) => new Set([...prev].filter((id) => !ids.includes(id))));

  const whileRunning = async (run: () => Promise<void>) => {
    bulkRunningRef.current = true;
    setBulkRunning(true);
    try {
      await run();
    } finally {
      bulkRunningRef.current = false;
      setBulkRunning(false);
    }
  };

  const removeFromList = async (ids: string[], fallback: string) => {
    if (!selectedCollection) return;
    try {
      await updateListGames(selectedCollection.id, "remove", ids);
      deselect(ids);
      router.refresh();
    } catch (error) {
      toastError(error, fallback);
    }
  };

  // Remove selected games from list
  const handleRemoveSelected = async () => {
    if (!selectedCollection || actionIds.length === 0) return;
    const ids = actionIds;
    const confirmed = await confirm({
      title: "Remove from list?",
      description: `${ids.length} game${ids.length !== 1 ? "s" : ""} will be removed from "${selectedCollection.name}". The games themselves are not deleted.${
        hiddenSelected ? ` Selected games hidden by filters (${hiddenSelected}) stay.` : ""
      }`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!confirmed) return;
    await whileRunning(() => removeFromList(ids, "Failed to remove games"));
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
    await removeFromList([gameId], "Failed to remove game");
  };

  // Errors show in the dialog, which stays open for a retry
  const handleSaveContributor = async (contributor: Contributor | null) => {
    if (!selectedCollection || !contributorFor) return;
    const ids = contributorFor === "selection" ? actionIds : [contributorFor.id];
    await whileRunning(async () => {
      await updateListGames(selectedCollection.id, "contributor", ids, contributor?.id ?? null);
      if (contributorFor === "selection") deselect(ids);
      router.refresh();
    });
  };

  // Admin game management handlers
  const handleShowInCollection = async (game: GameListData) => {
    const primaryCollection = collections.find((c) => c.isPrimary);
    if (!primaryCollection && collectionsError) {
      toastError(collectionsError, "Failed to add game");
      fetchCollections();
      return;
    }
    try {
      if (primaryCollection) {
        await updateListGames(primaryCollection.id, "add", [game.id]);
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

  const handleBulkScrape = () =>
    whileRunning(async () => {
      const ids = actionIds;
      const { failed, error } = await settleEach(ids, scrape);
      // What failed stays selected, as do the hidden games
      deselect(ids.filter((id) => !failed.includes(id)));
      if (failed.length) toastError(error, `${failed.length} of ${ids.length} failed`);
      await fetchQueueStatus();
    });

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
    try {
      await updateListGames(collectionId, "add", ids);
      deselect(ids);
      setShowAddToListDialog(false);
      setGameIdsToAddToList([]);
    } catch (error) {
      setAddToListError(error);
    }
    setAddingToList(false);
    // Refresh the game counts
    await fetchCollections();
  };

  // Rows are memoized: their callbacks must keep their identity
  const rowProps: SharedRowProps = {
    canManage,
    onSelect: toggleGameSelection,
    onToggleVisibility: useStableCallback(handleShowInCollection),
    onScrape: useStableCallback(handleScrape),
    onEditImages: setSelectedGameForImages,
    onAddToList: useStableCallback((id: string) => openAddToListDialog([id])),
    onRemoveFromList: useStableCallback(handleRemoveFromList),
    onEditContributor: setContributorFor,
    showRemoveFromList: !!isViewingList,
    hasManualLists,
    showContributorEdit: !!isViewingList,
    onRemoveFromCollection: selectedCollection ? undefined : setRemoving,
  };

  // Selection state derived values
  const allSelected = actionIds.length === filteredAndSortedGames.length && actionIds.length > 0;

  // To the list on screen or, on the home page, to the collection
  const canAddGames = canManage && (!!isViewingList || (!selectedCollection && !!primaryId));
  const handleGamesAdded = () => {
    router.refresh();
    // New games were queued for their details: start following them
    void fetchQueueStatus();
  };

  // Header actions
  const headerActions = isSharedView ? (
    // Shared view: only picking and signing in
    <div className="flex items-center gap-2">
      {pickGameButton}
      <Button variant="outline" size="sm" className="gap-2" render={<Link href="/login" />}>
          <LogIn className="size-4" />
          <span className="sr-only sm:not-sr-only">Sign In</span>
        </Button>
    </div>
  ) : (
    <div className="flex items-center gap-2">
      {canAddGames && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setListDialog("addGames")}
          className="gap-2"
        >
          <Plus className="size-4" />
          <span className="sr-only sm:not-sr-only">Add Games</span>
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
          <span className="sr-only sm:not-sr-only">{syncing ? "Syncing..." : "Sync"}</span>
        </Button>
      )}

      {pickGameButton}

      {/* List Actions Menu - when viewing a list */}
      {canManage && canManageList && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-9" aria-label="List actions" />}>
              <MoreVertical className="size-5" />
            </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setListDialog("edit")}>
              <Pencil className="size-4" />
              Edit List
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setListDialog("share")}>
              <Share2 className="size-4" />
              Share List
            </DropdownMenuItem>
            {isViewingList && (
              <DropdownMenuItem onClick={() => setListDialog("duplicate")}>
                <FolderPlus className="size-4" />
                Duplicate List
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => setListDialog("delete")}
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

      {notice && (
        <p role="alert" className="border-b border-destructive/30 bg-destructive/10 px-4 sm:px-6 py-2 text-sm text-destructive print:hidden">
          {notice}
        </p>
      )}

      {canManage && <QueueBanner queue={queue.store} onStop={handleStopQueue} />}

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
                  <span aria-hidden="true" className="text-muted-foreground/50">•</span>
                  {/* Time and locale differ between server and browser */}
                  <span suppressHydrationWarning>Synced {formatRelativeTime(lastSyncedAt)}</span>
                </>
              )}
              {selectedCollection?.description && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground/50 hidden sm:inline">•</span>
                  <span className="hidden sm:inline truncate max-w-[200px]">
                    {selectedCollection.description}
                  </span>
                </>
              )}
            </div>

            {/* Search bar */}
            {hasGames && (
              <div className="relative w-full sm:w-auto sm:min-w-[280px] sm:max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Search games..."
                  aria-label="Search games"
                  value={view.q}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-10 pr-10"
                />
                {view.q && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => update({ q: "" })}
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
        <p className="text-stone-500 text-[10px]">
          {isNarrowed ? `${filteredAndSortedGames.length} of ${games.length}` : displayGameCount} games
        </p>
      </div>

      {/* View Controls Bar - Compact strip */}
      {hasGames && (
        <div className="bg-muted/30 border-b border-border py-2.5 px-4 sm:px-6 print:hidden">
          <div className="max-w-7xl mx-auto lg:mx-0 lg:max-w-none flex items-center justify-between">
            {/* Left: Selection controls and View toggle */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              {/* Select All checkbox for those who may edit */}
              {canManage && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={allSelected}
                    indeterminate={!allSelected && actionIds.length > 0}
                    onCheckedChange={toggleAllGames}
                    aria-label="Select all games"
                    disabled={bulkRunning}
                  />
                  <span className="text-xs text-muted-foreground hidden sm:inline">
                    Select all
                  </span>
                </div>
              )}

              {canManage && actionIds.length + hiddenSelected > 0 && (
                <SelectionBar
                  count={actionIds.length}
                  hidden={hiddenSelected}
                  running={bulkRunning}
                  isViewingList={!!isViewingList}
                  hasManualLists={hasManualLists}
                  onScrape={handleBulkScrape}
                  onAddToList={() => openAddToListDialog(actionIds)}
                  onChangeContributor={() => setContributorFor("selection")}
                  onRemove={handleRemoveSelected}
                  onClear={clearSelection}
                />
              )}

              {/* Separator between selection and view controls */}
              {canManage && <div className="h-4 w-px bg-border hidden sm:block" />}

              {/* View Toggle */}
              <div className="flex items-center gap-0.5 bg-muted rounded-lg p-0.5">
                <Button
                  variant={viewMode === "card" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setViewMode("card")}
                  title="Card view"
                  aria-pressed={viewMode === "card"}
                >
                  <LayoutGrid className="size-4" />
                  <span className="sr-only">Card view</span>
                </Button>
                <Button
                  variant={viewMode === "list" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setViewMode("list")}
                  title="List view"
                  aria-pressed={viewMode === "list"}
                >
                  <List className="size-4" />
                  <span className="sr-only">List view</span>
                </Button>
                <Button
                  variant={viewMode === "table" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setViewMode("table")}
                  title="Table view"
                  aria-pressed={viewMode === "table"}
                >
                  <Table2 className="size-4" />
                  <span className="sr-only">Table view</span>
                </Button>
              </div>

              {/* Grouped view toggle - only for card/list views */}
              {viewMode !== "table" && (
                <Button
                  variant={view.grouped ? "default" : "ghost"}
                  size="sm"
                  onClick={() => update({ grouped: !view.grouped })}
                  title={view.grouped ? "Show flat list" : "Group by base game"}
                  aria-label="Group by base game"
                  aria-pressed={view.grouped}
                  className="gap-1.5"
                >
                  <Layers className="size-4" />
                  <span className="hidden sm:inline text-xs" aria-hidden="true">
                    {view.grouped ? "Grouped" : "Group"}
                  </span>
                </Button>
              )}

              <SortControl view={view} options={viewOptions} onChange={update} />

              <FilterSheet
                games={games}
                filters={view}
                matches={filteredAndSortedGames.length}
                canSeePlays={canSeePlays}
                canFilterPrevious={canFilterPrevious}
                onChange={update}
              />
            </div>

            {/* Right: Size slider (card view only, desktop only) */}
            {viewMode === "card" && (
              <div className="hidden sm:flex items-center gap-2">
                <span className="text-muted-foreground text-xs">Size:</span>
                <input
                  id="card-size"
                  aria-label="Cards per row"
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

      {hasGames && isNarrowed && (
        <FilterSummary
          filters={view}
          matches={filteredAndSortedGames.length}
          total={games.length}
          unknown={unknown}
          onChange={update}
          onClearAll={clearAll}
        />
      )}

      {/* Games Grid/List/Table */}
      <main className={cn(
        "max-w-7xl mx-auto lg:mx-0 lg:max-w-none print:px-0 print:py-0 print:max-w-none print:mx-0",
        viewMode === "table" ? "px-0 py-4" : "px-6 py-8"
      )}>
        {games.length === 0 && canFilterPrevious ? (
          <div className="text-center py-16">
            <h2 className="text-xl font-bold text-foreground mb-2">No games owned now</h2>
            <p className="text-muted-foreground mb-4">
              The games you had are under &quot;Previously owned&quot;.
            </p>
            <Button onClick={() => update({ previous: true })}>Show previously owned</Button>
          </div>
        ) : games.length === 0 && !selectedCollection ? (
          <Onboarding loggedIn={!!currentUser} bggUsername={bggUsername} />
        ) : games.length === 0 && selectedCollection ? (
          // Empty collection state
          <div className="text-center py-16">
            <div className="text-5xl mb-4">📦</div>
            <h2 className="text-xl font-bold text-foreground mb-2">This list is empty</h2>
            <p className="text-muted-foreground mb-4">
              {isAutomaticList
                ? "No game matches this list's rule right now."
                : <>Add games to &quot;{selectedCollection.name}&quot; to get started.</>}
            </p>
            {canManage && isViewingList && (
              <Button onClick={() => setListDialog("addGames")} className="gap-2">
                <Plus className="size-4" />
                Add Games
              </Button>
            )}
          </div>
        ) : filteredAndSortedGames.length === 0 ? (
          // Nothing matches the search and filters
          <div className="text-center py-16">
            <div className="text-5xl mb-4">🔍</div>
            <h2 className="text-xl font-bold text-foreground mb-2">No games found</h2>
            <p className="text-muted-foreground mb-4">
              {filterCount === 0
                ? `No games match "${view.q}"`
                : "No games match these filters. Try removing one."}
              {unknown > 0 && <span className="block text-sm">{unknownNote(unknown)}</span>}
            </p>
            <Button variant="link" onClick={clearAll} className="text-primary">
              {filterCount === 0 ? "Clear search" : "Clear filters"}
            </Button>
          </div>
        ) : viewMode === "card" ? (
          <CardGrid
            games={filteredAndSortedGames}
            groups={view.grouped ? groupedGames : null}
            columns={columns}
            rowProps={rowProps}
            selectedIds={selectedGameIds}
            scrapingIds={scrapingIds}
            queuedIds={queuedIds}
            pendingIds={pendingIds}
          />
        ) : viewMode === "list" ? (
          <RowList
            games={filteredAndSortedGames}
            groups={view.grouped ? groupedGames : null}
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
              canManage={canManage}
              selectedIds={selectedGameIds}
              onSelectGame={toggleGameSelection}
              sortField={view.sort as SortField}
              sortDirection={view.dir}
              onSort={handleTableSort}
              onToggleVisibility={handleShowInCollection}
              onScrape={handleScrape}
              onEditImages={setSelectedGameForImages}
              onAddToList={(id) => openAddToListDialog([id])}
              onRemoveFromList={handleRemoveFromList}
              onEditContributor={setContributorFor}
              scrapingIds={scrapingIds}
              queuedIds={queuedIds}
              showRemoveFromList={!!isViewingList}
              hasManualLists={hasManualLists}
              // A smart list holds only games of the collection
              showInCollectionColumn={!!selectedCollection && !selectedCollection.isPrimary && !isAutomaticList}
              showContributorEdit={!!isViewingList}
              onRemoveFromCollection={rowProps.onRemoveFromCollection}
            />
        )}
      </main>

      <HomeFooter
        bggUsername={selectedCollection ? null : bggUsername}
        printLabel={games.length > 0 ? (selectedCollection ? "Print List" : "Print Collection") : null}
      />

      {/* Dialogs */}
      {selectedCollection && (
        <ListManagementDialogs
          list={selectedCollection}
          open={listDialog}
          onClose={() => setListDialog(null)}
          existingGameIds={existingGameIds}
          showContributor={!!isViewingList}
          onGamesAdded={handleGamesAdded}
        />
      )}

      {!selectedCollection && canAddGames && primaryId && (
        <AddGamesToListDialog
          open={listDialog === "addGames"}
          onOpenChange={(open) => !open && setListDialog(null)}
          listId={primaryId}
          listName={collectionName || "My Collection"}
          existingGameIds={existingGameIds}
          isPrimary
          onGamesAdded={handleGamesAdded}
        />
      )}

      {removing && (
        <RemoveFromCollectionDialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          game={removing}
          onRemoved={() => router.refresh()}
        />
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

      {contributorFor && (
        <ContributorDialog
          open
          onOpenChange={(open) => !open && setContributorFor(null)}
          description={
            contributorFor === "selection"
              ? `Update the contributor for ${actionIds.length} selected game${actionIds.length !== 1 ? "s" : ""}.`
              : `Update who contributed "${contributorFor.name}" to this list.`
          }
          currentContributor={
            contributorFor === "selection" ? null : (contributorFor.contributor ?? null)
          }
          onSave={handleSaveContributor}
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
