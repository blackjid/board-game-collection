"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Dices, Download, List, MoreVertical, Plus, Route } from "lucide-react";
import { usePagedPlays } from "@/lib/use-paged-plays";
import { LoadMore } from "@/components/LoadMore";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { downloadFile, exportUrl } from "@/lib/download";
import { PageHeader } from "@/components/PageHeader";
import { EditPlayDialog } from "@/components/EditPlayDialog";
import { LogPlayDialog } from "@/components/LogPlayDialog";
import { useExpansions } from "@/lib/use-expansions";
import { playAgain } from "@/lib/play-prefill";
import { pageWidth } from "@/lib/page-width";
import { cn } from "@/lib/utils";
import { GameSelectorDialog, type SelectedGame } from "@/components/GameSelectorDialog";
import { PlayCalendar } from "./PlayCalendar";
import { PlayFilter, usePlayFilters, type PlayPageFilters } from "./PlayFilter";
import { dayId, PlayList, type PlayActions } from "./PlayList";
import { PlayTimeline } from "./PlayTimeline";
import { TrackGuestsDialog } from "@/components/TrackGuestsDialog";
import { WaitingPlays } from "@/components/WaitingPlays";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import type {
  GamePlayData,
  GamePlayPage,
  PlayFilterOptions,
  PlayPrefill,
  PlaySummary,
} from "@/types/play";

// ============================================================================
// Types
// ============================================================================

interface CurrentUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
}

interface GameOption {
  id: string;
  name: string;
  thumbnail: string | null;
  previouslyOwned?: boolean;
}

interface PlaysClientProps {
  plays: GamePlayPage;
  summary: PlaySummary;
  filters?: PlayPageFilters;
  filterOptions: PlayFilterOptions;
  games: GameOption[];
  /** Offered when searching for a game to log */
  previousGames?: GameOption[];
  currentUser: CurrentUser;
  /** The player the user is linked to */
  you?: string | null;
}

const VIEWS = [
  { view: "list", label: "List", icon: List },
  { view: "timeline", label: "Timeline", icon: Route },
] as const;

type View = (typeof VIEWS)[number]["view"];

/** Only the URL changes: both views show the plays already here */
function showView(view: View) {
  const params = new URLSearchParams(window.location.search);
  if (view === "timeline") params.set("view", view);
  else params.delete("view");
  const query = params.toString();
  window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
}

function ViewSwitch({ view, disabled }: { view: View; disabled: boolean }) {
  const other = VIEWS.find((v) => v.view !== view)!;
  return (
    <>
      {/* A phone has room for one button: the view it goes to */}
      <Button
        variant="ghost"
        size="icon"
        className="size-10 md:hidden"
        aria-label={`Show as ${other.label.toLowerCase()}`}
        disabled={disabled}
        onClick={() => showView(other.view)}
      >
        <other.icon className="size-4" />
      </Button>
      <div role="group" aria-label="View" className="mx-1 flex rounded-lg bg-muted p-0.5 max-md:hidden">
        {VIEWS.map(({ view: value, label, icon: Icon }) => (
          <Button
            key={value}
            variant="ghost"
            size="sm"
            aria-pressed={view === value}
            disabled={disabled}
            onClick={() => showView(value)}
            className="rounded-md text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
          >
            <Icon className="size-4" aria-hidden />
            <span className="max-lg:sr-only">{label}</span>
          </Button>
        ))}
      </div>
    </>
  );
}

/** Scroll to a day's first play, if it is loaded */
function showDay(day: string): boolean {
  const row = document.getElementById(dayId(day));
  if (!row) return false;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  return true;
}

// ============================================================================
// Plays Client Component
// ============================================================================

export function PlaysClient({
  plays: initialPlays,
  summary,
  filters = {},
  filterOptions,
  games,
  previousGames,
  currentUser,
  you,
}: PlaysClientProps) {
  const router = useRouter();
  const view: View = useSearchParams().get("view") === "timeline" ? "timeline" : "list";
  const filtering = usePlayFilters(filters);
  const { plays, total, hasMore, loading, error, loadMore, loadTo, remove } =
    usePagedPlays(initialPlays, 100, filters.gameId, filters.playerId);
  // A day picked in the calendar: the ref is the one still wanted, the state is
  // what the calendar shows and, once loaded, what there is to scroll to
  const jumpTo = useRef<string | null>(null);
  const [jump, setJump] = useState<{ day: string; loaded?: boolean; error?: unknown } | null>(null);
  // Narrow windows have the calendar behind a button
  const [showCalendar, setShowCalendar] = useState(false);
  const jumped = useRef(false);
  // Another view or filter drops the jump
  const listKey = `${view}/${filters.gameId}/${filters.playerId}`;
  const [jumpKey, setJumpKey] = useState(listKey);
  if (jumpKey !== listKey) {
    setJumpKey(listKey);
    setJump(null);
  }
  const [editingPlay, setEditingPlay] = useState<GamePlayData | null>(null);
  const [deletingPlay, setDeletingPlay] = useState<GamePlayData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [guest, setGuest] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  // Game selector state
  const [showGameSelector, setShowGameSelector] = useState(false);
  const [selectedGame, setSelectedGame] = useState<{
    id: string;
    name: string;
    image?: string | null;
  } | null>(null);
  const [showLogPlayDialog, setShowLogPlayDialog] = useState(false);
  const [prefill, setPrefill] = useState<PlayPrefill | null>(null);

  const editExpansions = useExpansions(editingPlay?.gameId);
  const availableExpansions = useExpansions(selectedGame?.id);

  const handleGameSelect = useCallback((selectedGames: SelectedGame[]) => {
    if (selectedGames.length > 0) {
      const game = selectedGames[0];
      setPrefill(null);
      setSelectedGame({ id: game.id, name: game.name, image: game.thumbnail });
      setShowLogPlayDialog(true);
    }
  }, []);

  useEffect(() => {
    jumpTo.current = null;
  }, [listKey]);

  useEffect(() => {
    if (!jump?.loaded || jumpTo.current !== jump.day) return;
    jumpTo.current = null;
    showDay(jump.day);
  }, [jump, plays]);

  const closeCalendar = () => {
    jumped.current = true;
    setShowCalendar(false);
  };

  const handleDay = async (day: string) => {
    if (jumpTo.current === day) return; // already on its way
    jumpTo.current = null;
    setJump(null);
    if (showDay(day)) return closeCalendar();
    jumpTo.current = day;
    setJump({ day });
    // Everything down to the end of that day
    const result = await loadTo(
      Object.entries(summary.days)
        .filter(([key]) => key >= day)
        .reduce((sum, [, { count }]) => sum + count, 0)
    );
    if (jumpTo.current !== day) return;
    if (!result || result.error) {
      jumpTo.current = null;
      setJump(result && { day, error: result.error });
    } else {
      setJump({ day, loaded: true });
      closeCalendar();
    }
  };

  const handlePlayAgain = (play: GamePlayData) => {
    setPrefill(playAgain(play));
    setSelectedGame({ id: play.gameId, name: play.game?.name || "Game", image: play.game?.thumbnail });
    setShowLogPlayDialog(true);
  };

  const handlePlayLogged = () => {
    setSelectedGame(null);
    setShowLogPlayDialog(false);
    router.refresh();
  };

  const handleDelete = async () => {
    if (!deletingPlay) return;

    setDeleting(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/plays/${deletingPlay.id}`, { method: "DELETE" });
      remove(deletingPlay.id);
      setDeletingPlay(null);
      router.refresh(); // so Back to /stats is not stale
    } catch (error) {
      setDeleteError(error);
    } finally {
      setDeleting(false);
    }
  };

  const handlePlayUpdated = () => {
    router.refresh();
  };

  const download = (name: "plays" | "collection", format: "csv" | "json") =>
    downloadFile(exportUrl(name, format)).catch((error) => toastError(error, "Export failed"));

  const actions: PlayActions = {
    canModify: (play) => currentUser.id === play.loggedById || currentUser.role === "admin",
    onPlayAgain: handlePlayAgain,
    onEdit: setEditingPlay,
    onDelete: setDeletingPlay,
    onTrackGuest: currentUser.role === "admin" ? setGuest : undefined,
  };
  const filtered = !!(filters.gameId || filters.playerId);
  const calendar = (
    <PlayCalendar summary={summary} jump={jump && !jump.loaded ? jump : null} onDay={handleDay} />
  );
  // The timeline's track uses whatever width there is
  const width = view === "list" ? "capped" : undefined;

  return (
    <div className="min-h-screen flex-1 bg-background">
      <PageHeader title="Plays" count={total} width={width}>
        {(total > 0 || filtered) && <PlayFilter {...filtering} options={filterOptions} you={you} />}
        {view === "list" && total > 0 && (
          <Popover
            open={showCalendar}
            onOpenChange={(open) => {
              jumped.current = false;
              setShowCalendar(open);
            }}
          >
            <PopoverTrigger
              render={
                <Button variant="ghost" size="icon" className="size-10 md:size-9 lg:hidden" aria-label="Calendar" />
              }
            >
              <CalendarDays className="size-4" />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              aria-label="Calendar"
              className="w-[min(21rem,calc(100vw-1rem))] text-sm lg:hidden"
              // After a jump the focus is on that day, not back up here
              finalFocus={() => !jumped.current}
            >
              {calendar}
            </PopoverContent>
          </Popover>
        )}
        <ViewSwitch view={view} disabled={filtering.pending} />
        <Button size="sm" onClick={() => setShowGameSelector(true)} className="max-md:size-10">
          <Plus className="size-4 md:hidden" aria-hidden />
          <span className="max-md:sr-only">Log play</span>
        </Button>
        {/* The collection too: members cannot open Settings */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" className="size-10 md:size-9" aria-label="More actions" />}
          >
            <MoreVertical className="size-[18px]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(total > 0 || filtered) && (
              <>
                {/* The export knows no filter */}
                <DropdownMenuItem onClick={() => download("plays", "csv")}>
                  <Download className="size-4" />
                  Export {filtered ? "all plays" : "plays"} as CSV
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => download("plays", "json")}>
                  <Download className="size-4" />
                  Export {filtered ? "all plays" : "plays"} as JSON
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onClick={() => download("collection", "csv")}>
              <Download className="size-4" />
              Export collection as CSV
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => download("collection", "json")}>
              <Download className="size-4" />
              Export collection as JSON
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <div className={cn(pageWidth(width), "pt-2 pb-14")}>
        <WaitingPlays userId={currentUser.id} />
        {total === 0 ? (
          <div className="py-16 text-center">
            <Dices className="mx-auto mb-4 size-12 text-muted-foreground/50" aria-hidden />
            <h2 className="mb-2 text-xl font-semibold">
              {filtered ? "No plays match these filters" : "No plays logged yet"}
            </h2>
            <p className="mb-6 text-muted-foreground">
              {filtered
                ? "Try another game or player."
                : "Start tracking your game sessions by logging your first play!"}
            </p>
            {filtered ? (
              <Button variant="outline" onClick={() => filtering.setFilters({})}>
                Clear filters
              </Button>
            ) : (
              <Button onClick={() => setShowGameSelector(true)}>
                <Plus className="size-4" />
                Log your first play
              </Button>
            )}
          </div>
        ) : (
          <div className="flex items-start gap-10">
            <div className="min-w-0 flex-1">
              {view === "list" ? (
                <PlayList plays={plays} days={summary.days} actions={actions} />
              ) : (
                <PlayTimeline plays={plays} winners={summary.winners} />
              )}
              <LoadMore
                shown={plays.length}
                total={total}
                noun="plays"
                hasMore={hasMore}
                loading={loading}
                error={error}
                onLoadMore={loadMore}
              />
            </div>
            {view === "list" && (
              <aside
                aria-label="Calendar"
                className="sticky top-[calc(5rem+var(--safe-top))] hidden w-[308px] shrink-0 pt-1 text-sm lg:block print:hidden"
              >
                {calendar}
              </aside>
            )}
          </div>
        )}
      </div>

      {/* Edit Play Dialog */}
      {editingPlay && (
        <EditPlayDialog
          open={!!editingPlay}
          onOpenChange={(open) => {
            if (!open) {
              setEditingPlay(null);
            }
          }}
          play={editingPlay}
          onPlayUpdated={handlePlayUpdated}
          availableExpansions={editExpansions}
        />
      )}

      {guest !== null && (
        <TrackGuestsDialog name={guest} onClose={() => setGuest(null)} onTracked={() => router.refresh()} />
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={!!deletingPlay}
        onOpenChange={(open) => {
          if (open) return;
          setDeletingPlay(null);
          setDeleteError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete play?</AlertDialogTitle>
            <AlertDialogDescription>
              The play of <strong>{deletingPlay?.game?.name || "this game"}</strong> cannot be
              brought back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ErrorNote error={deleteError} fallback="Failed to delete play" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Game Selector Dialog */}
      <GameSelectorDialog
        open={showGameSelector}
        onOpenChange={setShowGameSelector}
        mode="single"
        title="Log play"
        description="Choose a game to log a play session"
        collectionGames={games}
        previousGames={previousGames}
        onSelect={handleGameSelect}
      />

      {/* Log Play Dialog */}
      {selectedGame && (
        <LogPlayDialog
          open={showLogPlayDialog}
          onOpenChange={(open) => {
            if (!open) {
              setShowLogPlayDialog(false);
              setSelectedGame(null);
            }
          }}
          gameId={selectedGame.id}
          gameName={selectedGame.name}
          gameImage={selectedGame.image}
          prefill={prefill}
          onPlayLogged={handlePlayLogged}
          availableExpansions={availableExpansions}
        />
      )}
    </div>
  );
}
