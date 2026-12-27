"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { usePagedPlays } from "@/lib/use-paged-plays";
import { LoadMore } from "@/components/LoadMore";
import { PlayerName } from "@/components/PlayerName";
import { format } from "date-fns";
import {
  Trophy,
  MapPin,
  Clock,
  MessageSquare,
  Pencil,
  Trash2,
  Users,
  Calendar,
  Plus,
  Dice6,
  Package,
  RotateCcw,
  Download,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { downloadFile, exportUrl } from "@/lib/download";
import { SiteHeader } from "@/components/SiteHeader";
import { EditPlayDialog } from "@/components/EditPlayDialog";
import { LogPlayDialog } from "@/components/LogPlayDialog";
import { useExpansions } from "@/lib/use-expansions";
import { playAgain } from "@/lib/play-prefill";
import { GameSelectorDialog, type SelectedGame } from "@/components/GameSelectorDialog";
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
import type { GamePlayData, GamePlayPage, PlayPrefill } from "@/types/play";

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
  games: GameOption[];
  /** Offered when searching for a game to log */
  previousGames?: GameOption[];
  currentUser: CurrentUser;
}

// ============================================================================
// Play Card Component
// ============================================================================

function PlayCard({
  play,
  currentUser,
  onPlayAgain,
  onEdit,
  onDelete,
}: {
  play: GamePlayData;
  currentUser: CurrentUser;
  onPlayAgain: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const canModify = currentUser.id === play.loggedById || currentUser.role === "admin";

  return (
    <div className="flex gap-4 p-4 rounded-lg border border-border bg-card hover:bg-card/80 transition-colors">
      {/* Game Thumbnail */}
      <Link href={`/game/${play.gameId}`} className="shrink-0" aria-label={play.game?.name || "Game"}>
        <div className="relative w-16 h-16 rounded-md overflow-hidden bg-muted">
          {play.game?.thumbnail ? (
            <Image
              src={play.game.thumbnail}
              alt={play.game?.name || "Game"}
              fill
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-muted-foreground">
              <Users className="size-6" />
            </div>
          )}
        </div>
      </Link>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href={`/game/${play.gameId}`}
                className="font-semibold text-foreground hover:text-primary transition-colors"
              >
                {play.game?.name || "Unknown Game"}
              </Link>
              {play.expansionsUsed && play.expansionsUsed.length > 0 && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded" title={play.expansionsUsed.map(e => e.name).join(", ")}>
                  <Package className="size-3" />
                  +{play.expansionsUsed.length} expansion{play.expansionsUsed.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-sm text-muted-foreground mt-1">
              <span className="flex items-center gap-1">
                <Calendar className="size-3.5" />
                {format(new Date(play.playedAt), "MMM d, yyyy")}
              </span>
              {play.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="size-3.5" />
                  {play.location}
                </span>
              )}
              {play.duration && (
                <span className="flex items-center gap-1">
                  <Clock className="size-3.5" />
                  {play.duration}m
                </span>
              )}
            </div>
          </div>

          {/* Actions */}
          {canModify && (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={onEdit}
                aria-label={`Edit play of ${play.game?.name || "this game"}`}
                className="h-8 w-8 p-0"
              >
                <Pencil className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onDelete}
                aria-label={`Delete play of ${play.game?.name || "this game"}`}
                className="h-8 w-8 p-0 text-destructive hover:text-destructive"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          )}
        </div>

        {/* Players */}
        <div className="mt-2 flex flex-wrap gap-2">
          {play.players.map((player) => (
            <span
              key={player.id}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${
                player.isWinner
                  ? "bg-primary/20 text-warning"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {player.isWinner && <Trophy className="size-3" />}
              <PlayerName player={player} />
            </span>
          ))}
        </div>

        {/* Notes */}
        {play.notes && (
          <div className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
            <MessageSquare className="size-3.5 mt-0.5 shrink-0" />
            <span className="line-clamp-2">{play.notes}</span>
          </div>
        )}

        {/* Logged by */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            Logged by {play.loggedById ? play.loggedBy?.name || "Unknown" : "Deleted user"}
          </span>
          <Button variant="outline" size="sm" onClick={onPlayAgain} className="h-8">
            <RotateCcw className="size-3.5" />
            Play again
          </Button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Plays Client Component
// ============================================================================

export function PlaysClient({ plays: initialPlays, games, previousGames, currentUser }: PlaysClientProps) {
  const router = useRouter();
  const { plays, total, hasMore, loading, error, loadMore, remove } =
    usePagedPlays(initialPlays, 100);
  const [editingPlay, setEditingPlay] = useState<GamePlayData | null>(null);
  const [deletingPlay, setDeletingPlay] = useState<GamePlayData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  // Game selector state
  const [showGameSelector, setShowGameSelector] = useState(false);
  const [selectedGame, setSelectedGame] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [showLogPlayDialog, setShowLogPlayDialog] = useState(false);
  const [prefill, setPrefill] = useState<PlayPrefill | null>(null);

  const editExpansions = useExpansions(editingPlay?.gameId);
  const availableExpansions = useExpansions(selectedGame?.id);

  const handleGameSelect = useCallback((selectedGames: SelectedGame[]) => {
    if (selectedGames.length > 0) {
      const game = selectedGames[0];
      setPrefill(null);
      setSelectedGame({ id: game.id, name: game.name });
      setShowLogPlayDialog(true);
    }
  }, []);

  const handlePlayAgain = (play: GamePlayData) => {
    setPrefill(playAgain(play));
    setSelectedGame({ id: play.gameId, name: play.game?.name || "Game" });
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

  // Header actions
  const headerActions = (
    <>
      {/* The collection too: members cannot open Settings */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2">
            <Download className="size-4" />
            <span className="sr-only sm:not-sr-only">Export</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {total > 0 && (
            <>
              <DropdownMenuItem onClick={() => download("plays", "csv")}>Plays as CSV</DropdownMenuItem>
              <DropdownMenuItem onClick={() => download("plays", "json")}>Plays as JSON</DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={() => download("collection", "csv")}>Collection as CSV</DropdownMenuItem>
          <DropdownMenuItem onClick={() => download("collection", "json")}>Collection as JSON</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        onClick={() => setShowGameSelector(true)}
        className="gap-2"
        size="sm"
      >
        <Plus className="size-4" />
        <span className="sr-only sm:not-sr-only">Log Play</span>
      </Button>
    </>
  );

  return (
    <div className="flex-1 min-h-screen bg-background">
      <SiteHeader breadcrumbs={[{ label: "Plays" }]} actions={headerActions} />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground">Play History</h1>
          <p className="text-muted-foreground mt-1">
            All your logged game sessions
          </p>
        </div>

        {total === 0 ? (
          <div className="text-center py-16">
            <Dice6 className="size-12 mx-auto text-muted-foreground/50 mb-4" />
            <h2 className="text-xl font-semibold text-foreground mb-2">
              No plays logged yet
            </h2>
            <p className="text-muted-foreground mb-6">
              Start tracking your game sessions by logging your first play!
            </p>
            <Button onClick={() => setShowGameSelector(true)}>
              <Plus className="size-4 mr-2" />
              Log Your First Play
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {plays.map((play) => (
              <PlayCard
                key={play.id}
                play={play}
                currentUser={currentUser}
                onPlayAgain={() => handlePlayAgain(play)}
                onEdit={() => setEditingPlay(play)}
                onDelete={() => setDeletingPlay(play)}
              />
            ))}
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
        )}
      </main>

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
            <AlertDialogTitle>Delete Play?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this play log for{" "}
              <strong>{deletingPlay?.game?.name || "this game"}</strong>. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ErrorNote error={deleteError} fallback="Failed to delete play" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // Stay open until the server has answered
                e.preventDefault();
                handleDelete();
              }}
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
        title="Log a Play"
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
          prefill={prefill}
          onPlayLogged={handlePlayLogged}
          availableExpansions={availableExpansions}
        />
      )}
    </div>
  );
}
