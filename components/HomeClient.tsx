"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { PackageOpen, Plus, SearchX, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { pageWidth } from "@/lib/page-width";
import { NO_FILTERS, filterGames, sortGames } from "@/lib/list-view";

import { LogPlayDialog } from "@/components/LogPlayDialog";
import { GameTable, type SortField } from "@/components/GameTable";
import { ContributorDialog } from "@/components/ContributorDialog";
import type { Contributor } from "@/components/ContributorSelector";
import { groupGamesByBaseGame, isOwned, type GameGroup, type GameListData } from "@/lib/game-data";
import { saveUIPreference } from "@/lib/cookies";
import { useShareToken } from "@/components/ShareTokenProvider";
import { withShareToken } from "@/lib/share";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch, settleEach } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import { setListLocked, updateListGames } from "@/lib/collection-requests";
import { AddGamesToListDialog } from "@/components/AddGamesToListDialog";
import { DeleteGameDialog } from "@/components/DeleteGameDialog";
import { LendDialog } from "@/components/LendDialog";
import { returnGame } from "@/lib/return-game";
import { removeFromCollection } from "@/lib/remove-from-collection";
import { canManageCollection } from "@/lib/roles";
import { AddToListDialog } from "@/components/home/AddToListDialog";
import { HomeFooter } from "@/components/home/HomeFooter";
import { ListManagementDialogs, type ListDialog } from "@/components/home/ListManagementDialogs";
import { Shelf, RowList, type SharedRowProps } from "@/components/home/GameViews";
import { ImageEditorDialog } from "@/components/home/ImageEditorDialog";
import { Onboarding } from "@/components/home/Onboarding";
import { QueueBanner } from "@/components/home/QueueBanner";
import { useExpansions } from "@/lib/use-expansions";
import { useScrapeQueue } from "@/components/home/scrape-queue";
import { useStableCallback } from "@/lib/hooks";
import { FilterPopover, FilterSummary, activeFilters, unknownNote } from "@/components/home/Filters";
import { CollectionHeader, type ViewMode } from "@/components/home/CollectionHeader";
import { useListView } from "@/components/home/useListView";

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
  isLocked?: boolean;
  isWishlist?: boolean;
  shareToken?: string | null;
  autoRuleType?: string | null;
  autoRuleConfig?: string | null;
  gameCount: number;
}

interface CollectionSummary {
  id: string;
  name: string;
  type: string;
  isPrimary: boolean;
  isLocked?: boolean;
  isWishlist?: boolean;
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
  currentUser: CurrentUser | null;
  selectedCollection: SelectedCollection | null;
  initialViewMode?: "card" | "list" | "table";
  initialCardSize?: number;
  isSharedView?: boolean;
  /** Why the visitor was sent here */
  notice?: string;
  /** A smart list's rule in plain words */
  ruleText?: string;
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
  currentUser,
  selectedCollection,
  initialViewMode = "card",
  initialCardSize = 6,
  isSharedView = false,
  notice,
  ruleText,
}: HomeClientProps) {
  const router = useRouter();

  // UI preferences - initialize from server-provided values (no flash!)
  // Covers per row, from when it was a slider: 4 or fewer means large ones
  const [cardSize, setCardSize] = useState(initialCardSize);
  const largeCovers = cardSize <= 4;
  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);

  // Search, filters, sort and grouping live in the URL
  const isAutomaticList = selectedCollection?.type === "automatic";
  const canSeePlays = !!currentUser;
  const canFilterPrevious = previousGames.length > 0;
  const canFilterLent = ownedGames.some((game) => game.lentTo);
  const viewOptions = { canSeePlays, isAutomatic: isAutomaticList, canFilterPrevious, canFilterLent };
  const { view, update, setQuery } = useListView(viewOptions);
  // Everything below lists, counts and selects within this
  const games = view.previous ? previousGames : ownedGames;
  const displayGameCount = selectedCollection || view.previous ? games.length : totalGames;
  // The controls stay when all that is left was once owned
  const hasGames = games.length > 0 || canFilterPrevious;

  // Admin list management state
  const [listDialog, setListDialog] = useState<ListDialog | null>(null);
  const [lendingGame, setLendingGame] = useState<GameListData | null>(null);
  const [deletingGame, setDeletingGame] = useState<GameListData | null>(null);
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
  const [loggingGame, setLoggingGame] = useState<GameListData | null>(null);

  // All the game's expansions, not only those on this page
  const loggingExpansions = useExpansions(loggingGame?.id);

  const canManage = canManageCollection(currentUser);
  const queue = useScrapeQueue(canManage);
  const fetchQueueStatus = queue.refresh;
  const queuedIds = useMemo(() => new Set(queue.queued.split(",")), [queue.queued]);
  const pendingIds = useMemo(() => new Set(queue.pending.split(",")), [queue.pending]);
  const isViewingList = selectedCollection && !selectedCollection.isPrimary && selectedCollection.type === "manual";
  // Its games stay as they are until it is unlocked
  const isLocked = !!selectedCollection?.isLocked;
  const isWishlist = !!selectedCollection?.isWishlist;
  const hasContributors = !!isViewingList && !isWishlist;
  // Its games come from a rule, but it is edited, shared and deleted alike
  const canManageList = !!isViewingList || isAutomaticList;

  // Manual collections only (for add to list)
  const manualCollections = collections.filter((c) => c.type === "manual" && !c.isPrimary);
  // A wishlist takes no owned game
  const listsFor = (someOwned: boolean) => manualCollections.filter((c) => !someOwned || !c.isWishlist);
  // A failed load keeps the menu entry: its dialog explains and retries
  const hasManualLists = listsFor(!isViewingList && !view.previous).length > 0 || !!collectionsError;

  // The home page is headed "Games"; print names the collection
  const printName = selectedCollection
    ? selectedCollection.name
    : `${collectionName || "Board Game"} Collection`;

  // Get the link for "Pick a Game" - use slug-based URL for lists
  const shareToken = useShareToken();
  const pickGameHref = isWishlist
    ? undefined
    : selectedCollection?.slug
    ? withShareToken(`/pick/lists/${selectedCollection.slug}`, shareToken)
    : "/pick";

  // Set of existing game IDs in this list (for AddGamesToListDialog)
  const existingGameIds = useMemo(
    () => new Set(ownedGames.map((g) => g.id)),
    [ownedGames]
  );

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
    saveUIPreference("cardSize", cardSize);
  }, [cardSize]);

  const { matches, unknown } = useMemo(() => filterGames(games, view), [games, view]);
  const filteredAndSortedGames = useMemo(
    () => sortGames(matches, view.sort, view.dir),
    [matches, view.sort, view.dir]
  );
  const filterCount = activeFilters(view).length;
  const isNarrowed = filterCount > 0 || view.q.trim() !== "";
  // Viewing what was once owned is another shelf, not a search within one
  const narrowedToMatches = view.q.trim() !== "" || filterCount > (view.previous ? 1 : 0);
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

  const selectAll = () => {
    if (bulkRunningRef.current) return;
    setSelectedGameIds((prev) => new Set([...prev, ...filteredAndSortedGames.map((g) => g.id)]));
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

  const handleToggleLock = async () => {
    if (!selectedCollection) return;
    try {
      await setListLocked(selectedCollection.id, !isLocked);
      router.refresh();
      // "Add to list" shows which are locked
      void fetchCollections();
    } catch (error) {
      toastError(error, isLocked ? "Failed to unlock list" : "Failed to lock list");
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
      toastError(error, "Failed to refresh details");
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
      toastError(error, "Failed to stop");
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

  const handleRemoveFromCollection = useStableCallback((game: GameListData) =>
    void removeFromCollection(game, () => router.refresh())
  );

  const handleReturn = useStableCallback((game: GameListData) =>
    void returnGame(game, () => router.refresh())
  );

  const selecting = canManage && actionIds.length + hiddenSelected > 0;

  // Rows are memoized: their callbacks must keep their identity
  const rowProps: SharedRowProps = {
    canManage,
    selecting,
    onSelect: toggleGameSelection,
    onLogPlay: setLoggingGame,
    onToggleVisibility: useStableCallback(handleShowInCollection),
    onScrape: useStableCallback(handleScrape),
    onEditImages: setSelectedGameForImages,
    onAddToList: useStableCallback((id: string) => openAddToListDialog([id])),
    onRemoveFromList: useStableCallback(handleRemoveFromList),
    onEditContributor: setContributorFor,
    showRemoveFromList: !!isViewingList && !isLocked,
    hasManualLists,
    showContributorEdit: hasContributors,
    onLend: setLendingGame,
    onReturn: handleReturn,
    onRemoveFromCollection: selectedCollection ? undefined : handleRemoveFromCollection,
    onDeleteGame: selectedCollection ? undefined : setDeletingGame,
  };

  // To the list on screen or, on the home page, to the collection
  const canAddGames = canManage && ((!!isViewingList && !isLocked) || (!selectedCollection && !!primaryId));
  const handleGamesAdded = () => {
    router.refresh();
    // New games were queued for their details: start following them
    void fetchQueueStatus();
  };

  const sort = {
    view,
    options: viewOptions,
    onChange: update,
    canGroup: viewMode !== "table",
    largeCovers: viewMode === "card" ? largeCovers : null,
    onLargeCovers: (large: boolean) => setCardSize(large ? 4 : 6),
  };

  const printTitle = (
    <>
      {printName}
      {isNarrowed && ` (${filteredAndSortedGames.length} of ${games.length})`}
    </>
  );

  return (
    <div className="flex-1 min-w-0 min-h-screen bg-background print:bg-white">
        <CollectionHeader
          title={
            <>
              <span className="print:hidden">
                {selecting ? (
                  <span role="status">
                    {actionIds.length}{" "}
                    <span data-word>selected</span>
                  </span>
                ) : selectedCollection ? (
                  selectedCollection.name
                ) : (
                  // A phone has no sidebar to name the collection
                  <>
                    <span className="md:hidden">{collectionName || "Games"}</span>
                    <span className="max-md:hidden">Games</span>
                  </>
                )}
              </span>
              <span className="hidden print:inline">{printTitle}</span>
            </>
          }
          count={displayGameCount}
          showSidebarTrigger={!isSharedView}
          controls={
            hasGames
              ? {
                  query: view.q,
                  onQuery: setQuery,
                  onClearQuery: () => update({ q: "" }),
                  filter: (
                    <FilterPopover
                      games={games}
                      filters={view}
                      matches={filteredAndSortedGames.length}
                      canSeePlays={canSeePlays}
                      canFilterPrevious={canFilterPrevious}
                      canFilterLent={canFilterLent}
                      onChange={update}
                      sort={sort}
                    />
                  ),
                  sort,
                  viewMode,
                  onViewMode: setViewMode,
                }
              : null
          }
          onAddGames={canAddGames ? () => setListDialog("addGames") : undefined}
          pickHref={games.length > 0 ? pickGameHref : undefined}
          pickFrom={selectedCollection?.name ?? collectionName ?? "the collection"}
          showSignIn={isSharedView}
          onSelectAll={canManage && filteredAndSortedGames.length > 0 ? selectAll : undefined}
          matches={filteredAndSortedGames.length}
          narrowed={isNarrowed}
          printLabel={games.length > 0 ? (selectedCollection ? "Print list" : "Print collection") : null}
          onListAction={!isSharedView && canManage && canManageList ? setListDialog : undefined}
          locked={isLocked}
          onToggleLock={isViewingList ? handleToggleLock : undefined}
          canDuplicate={!!isViewingList && !isWishlist}
          selection={
            selecting
              ? {
                  count: actionIds.length,
                  hidden: hiddenSelected,
                  running: bulkRunning,
                  isViewingList: !!isViewingList,
                  hasContributors,
                  locked: isLocked,
                  hasManualLists,
                  onSelectAll: selectAll,
                  matches: filteredAndSortedGames.length,
                  onScrape: handleBulkScrape,
                  onAddToList: () => openAddToListDialog(actionIds),
                  onChangeContributor: () => setContributorFor("selection"),
                  onRemove: handleRemoveSelected,
                  onClear: clearSelection,
                }
              : null
          }
        />

      {notice && (
        <p role="alert" className="border-b border-destructive/30 bg-destructive/10 px-4 md:px-7 py-2 text-sm text-destructive print:hidden">
          {notice}
        </p>
      )}

      {canManage && <QueueBanner queue={queue.store} onStop={handleStopQueue} />}

      {ruleText && (
        <div className={cn(pageWidth(), "flex flex-wrap items-center gap-x-2 pb-2 text-muted-foreground print:hidden")}>
          <Zap className="size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 sm:flex-none">{ruleText}. Updates by itself.</p>
          {canManage && !isSharedView && (
            <Button
              variant="ghost"
              className="h-10 text-foreground md:h-9"
              onClick={() => setListDialog("edit")}
            >
              Edit rule
            </Button>
          )}
        </div>
      )}

      {selectedCollection?.description && (
        <p className={cn(pageWidth(), "pb-2 text-sm text-muted-foreground print:hidden")}>
          {selectedCollection.description}
        </p>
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
      <main className={cn(pageWidth(), "pb-12 pt-2 print:p-0", viewMode === "table" && "md:px-4")}>
        {games.length === 0 && canFilterPrevious ? (
          <div className="text-center py-16">
            <h2 className="text-xl font-bold text-foreground mb-2">No games owned now</h2>
            <p className="text-muted-foreground mb-4">
              The games you had are under &quot;Previously owned&quot;.
            </p>
            <Button onClick={() => update({ previous: true })}>Show previously owned</Button>
          </div>
        ) : games.length === 0 && !selectedCollection ? (
          <Onboarding
            loggedIn={!!currentUser}
            isAdmin={currentUser?.role === "admin"}
            onAddGames={canAddGames ? () => setListDialog("addGames") : undefined}
          />
        ) : games.length === 0 && selectedCollection ? (
          // Empty collection state
          <div className="text-center py-16">
            <PackageOpen className="mx-auto mb-4 size-12 text-muted-foreground/50" aria-hidden />
            <h2 className="text-xl font-bold text-foreground mb-2">This list is empty</h2>
            <p className="text-muted-foreground mb-4">
              {isAutomaticList
                ? "No game matches this list's rule right now."
                : isLocked
                  ? "It is locked. Unlock it to add games."
                  : <>Add games to &quot;{selectedCollection.name}&quot; to get started.</>}
            </p>
            {canAddGames && (
              <Button onClick={() => setListDialog("addGames")} className="gap-2">
                <Plus className="size-4" />
                Add games
              </Button>
            )}
          </div>
        ) : filteredAndSortedGames.length === 0 ? (
          // Nothing matches the search and filters
          <div className="text-center py-16">
            <SearchX className="mx-auto mb-4 size-12 text-muted-foreground/50" aria-hidden />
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
          <Shelf
            games={filteredAndSortedGames}
            groups={view.grouped ? groupedGames : null}
            narrowed={narrowedToMatches}
            largeCovers={largeCovers}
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
            narrowed={narrowedToMatches}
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
              onLogPlay={setLoggingGame}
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
              showRemoveFromList={rowProps.showRemoveFromList}
              hasManualLists={hasManualLists}
              // A smart list holds only games of the collection, a wishlist none
              showInCollectionColumn={!isWishlist && !!selectedCollection && !selectedCollection.isPrimary && !isAutomaticList}
              showContributorEdit={hasContributors}
              onLend={rowProps.onLend}
              onReturn={rowProps.onReturn}
              onRemoveFromCollection={rowProps.onRemoveFromCollection}
              onDeleteGame={rowProps.onDeleteGame}
            />
        )}
      </main>

      <HomeFooter />

      {/* Dialogs */}
      {selectedCollection && (
        <ListManagementDialogs
          list={selectedCollection}
          open={listDialog}
          onClose={() => setListDialog(null)}
          existingGameIds={existingGameIds}
          showContributor={hasContributors}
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

      {lendingGame && (
        <LendDialog game={lendingGame} onClose={() => setLendingGame(null)} onSaved={() => router.refresh()} />
      )}

      {deletingGame && (
        <DeleteGameDialog
          game={deletingGame}
          owned={!deletingGame.previouslyOwned}
          onClose={() => setDeletingGame(null)}
          onDeleted={() => router.refresh()}
        />
      )}

      {confirmDialog}

      {loggingGame && (
        <LogPlayDialog
          open
          onOpenChange={(open) => !open && setLoggingGame(null)}
          gameId={loggingGame.id}
          gameName={loggingGame.name}
          gameImage={loggingGame.selectedThumbnail || loggingGame.thumbnail || loggingGame.image}
          availableExpansions={loggingExpansions}
          onPlayLogged={() => router.refresh()}
        />
      )}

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
        lists={listsFor(games.some((g) => gameIdsToAddToList.includes(g.id) && isOwned(g)))}
        adding={addingToList}
        addError={addToListError}
        loadError={collectionsError}
        onRetryLoad={() => void fetchCollections()}
        onAdd={handleDialogAddToList}
      />
    </div>
  );
}
