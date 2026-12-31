"use client";

import { useState, useCallback, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePagedPlays } from "@/lib/use-paged-plays";
import { LoadMore } from "@/components/LoadMore";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  ListPlus,
  Loader2,
  MessageCircleQuestion,
  Plus,
} from "lucide-react";
import type { GameData } from "@/lib/game-data";
import type { ManualListSummary } from "@/lib/collections";
import type { GamePlayData, GamePlayPage, PlayPrefill } from "@/types/play";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { WaitingPlays } from "@/components/WaitingPlays";
import { PageHeader } from "@/components/PageHeader";
import { pageWidth } from "@/lib/page-width";
import { LockedIcon } from "@/components/LockedIcon";
import { CreateListDialog } from "@/components/ListDialogs";
import { LogPlayDialog } from "@/components/LogPlayDialog";
import { playAgain } from "@/lib/play-prefill";
import { EditPlayDialog } from "@/components/EditPlayDialog";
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
import { toast } from "sonner";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import { updateListGames } from "@/lib/collection-requests";
import { canManageCollection } from "@/lib/roles";
import { useHasAsk } from "@/lib/signed-in";
import { toastError } from "@/lib/toast-error";
import { useShareToken } from "@/components/ShareTokenProvider";
import { GameAbout } from "./GameAbout";
import { GameHero } from "./GameHero";
import { TrackGuestsDialog } from "@/components/TrackGuestsDialog";
import { PlayRow } from "./PlayRow";
import { RelatedGames } from "./RelatedGames";

function subscribeToScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

interface CurrentUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
}

interface GameDetailClientProps {
  game: GameData;
  /** Where the game is listed, for the back link */
  parent?: { label: string; href: string };
  currentUser: CurrentUser | null;
  lists: ManualListSummary[];
  plays: GamePlayPage;
  /** Server-rendered play statistics, for logged-in users */
  stats?: React.ReactNode;
  /** Signed in only: see OwnershipPanel */
  ownership?: React.ReactNode;
  /** For those who may edit it: see OwnershipMenu */
  ownershipMenu?: React.ReactNode;
  /** Who has the game, while it is lent out */
  lentTo?: string;
}

export function GameDetailClient({ game, parent = { label: "Games", href: "/" }, currentUser, lists: allLists, plays: initialPlays, stats, ownership, ownershipMenu, lentTo }: GameDetailClientProps) {
  const router = useRouter();
  // A wishlist takes no owned game
  const owned = !!game.collections?.some((c) => c.isPrimary);
  const lists = allLists.filter((list) => !owned || !list.isWishlist);
  // The header is clear over the backdrop until content scrolls under it
  const scrolled = useSyncExternalStore(
    subscribeToScroll,
    () => window.scrollY > 0,
    () => false
  );
  // Terms link to the filtered home page: not for share-link visitors, who
  // would leave their list, nor for anonymous ones if home doesn't have the game
  const shareToken = useShareToken();
  const canFilterHome =
    !shareToken && (!!currentUser || owned);
  const {
    plays,
    total: totalPlays,
    hasMore,
    loading: loadingPlays,
    error: playsError,
    loadMore,
    remove,
  } = usePagedPlays(initialPlays, 20, game.id);
  const [showCreateListDialog, setShowCreateListDialog] = useState(false);
  const [showLogPlayDialog, setShowLogPlayDialog] = useState(false);
  const [prefill, setPrefill] = useState<PlayPrefill | null>(null);
  const [guest, setGuest] = useState<string | null>(null);
  const [editingPlay, setEditingPlay] = useState<GamePlayData | null>(null);
  const [deletingPlay, setDeletingPlay] = useState<GamePlayData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const [togglingListId, setTogglingListId] = useState<string | null>(null);
  const [localListMembership, setLocalListMembership] = useState<Map<string, boolean>>(() => {
    // Initialize with current membership from lists prop
    const map = new Map<string, boolean>();
    lists.forEach((list) => {
      map.set(list.id, list.gameIds.includes(game.id));
    });
    return map;
  });

  const canManage = canManageCollection(currentUser);
  const mayAsk = useHasAsk();
  const isLoggedIn = !!currentUser;

  // Use selectedThumbnail if available, otherwise fall back to image/thumbnail
  const mainImage = game.selectedThumbnail || game.image || game.thumbnail || null;

  // Check if game is in a list
  const isInList = useCallback(
    (listId: string) => localListMembership.get(listId) ?? false,
    [localListMembership]
  );

  const gameBody = {
    gameId: game.id,
    name: game.name,
    yearPublished: game.yearPublished,
    isExpansion: game.isExpansion,
  };

  // Toggle game in/out of a list
  const toggleListMembership = async (listId: string) => {
    const currentlyInList = isInList(listId);
    setTogglingListId(listId);

    try {
      if (currentlyInList) {
        await updateListGames(listId, "remove", [game.id]);
      } else {
        await updateListGames(listId, "add", [gameBody]);
      }
      setLocalListMembership((prev) => new Map(prev).set(listId, !currentlyInList));
      router.refresh(); // "In lists"
    } catch (error) {
      toastError(error, currentlyInList ? "Failed to remove from list" : "Failed to add to list");
    } finally {
      setTogglingListId(null);
    }
  };

  // Handle deleting a play
  const handleDeletePlay = async () => {
    if (!deletingPlay) return;

    setDeleting(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/plays/${deletingPlay.id}`, { method: "DELETE" });
      remove(deletingPlay.id);
      setDeletingPlay(null);
      router.refresh(); // the stats
    } catch (error) {
      setDeleteError(error);
    } finally {
      setDeleting(false);
    }
  };

  // Check if user can modify a play
  const canModifyPlay = (play: GamePlayData) =>
    currentUser && (currentUser.id === play.loggedById || currentUser.role === "admin");

  // Handle creating a new list and adding the game to it
  const handleListCreated = async (newList: { id: string; name: string }) => {
    // Add the game to the newly created list
    try {
      await updateListGames(newList.id, "add", [gameBody]);
      // Update local state
      setLocalListMembership((prev) => new Map(prev).set(newList.id, true));
    } catch (error) {
      toastError(error, "List created, but the game was not added");
    }
    // The list exists either way
    router.refresh();
  };

  // Only base games can be logged; visitors get "Let's play!"
  const hasPlayButton = !isLoggedIn || !game.isExpansion;
  const availableExpansions = game.expansions
    .filter((e) => e.inCollection)
    .map((e) => ({ id: e.id, name: e.name, thumbnail: e.thumbnail }));

  const hasRelated =
    game.requiredGames.length > 0 ||
    (game.isExpansion ? isLoggedIn || game.expandsGames.length > 0 : game.expansions.length > 0);
  const hasMain = isLoggedIn || totalPlays > 0 || hasRelated;

  // Side by side at the bottom of a phone, within reach; in the header from md
  const bottom = "max-md:fixed max-md:bottom-[max(1rem,env(safe-area-inset-bottom))] max-md:h-12 max-md:text-base max-md:shadow-lg";
  const ask = mayAsk && (
    <Link
      href={`/ask/game/${game.id}`}
      data-fixed-action
      className={cn(
        buttonVariants({ variant: "ghost" }),
        "gap-2 max-md:glass max-md:left-4 md:order-first md:h-9",
        bottom,
        hasPlayButton ? "max-md:w-[6.25rem]" : "max-md:right-4"
      )}
    >
      <MessageCircleQuestion className="size-4 max-md:size-[18px]" aria-hidden />
      Ask
    </Link>
  );

  const headerActions = (
    <>
      {canManage && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" className="h-10 min-w-10 gap-2 max-md:px-2 md:h-9" />}>
              <ListPlus className="size-4" />
              <span className="max-md:sr-only">Add to list</span>
            </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 max-md:w-66">
            {lists.length === 0 ? (
              <div className="px-2 py-3 text-sm text-muted-foreground text-center">
                No lists yet
              </div>
            ) : (
              lists.map((list) => {
                const inList = isInList(list.id);
                const isToggling = togglingListId === list.id;

                return (
                  <DropdownMenuItem
                    key={list.id}
                    onClick={() => toggleListMembership(list.id)}
                    disabled={isToggling || list.isLocked}
                    role="menuitemcheckbox"
                    aria-checked={inList}
                    className="flex items-center gap-2"
                  >
                    <div
                      className={cn(
                        "size-4 rounded border flex items-center justify-center",
                        inList
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-muted-foreground"
                      )}
                    >
                      {isToggling ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : inList ? (
                        <Check className="size-3" />
                      ) : null}
                    </div>
                    <span className="flex-1 truncate">{list.name}</span>
                    {list.isLocked && <LockedIcon />}
                  </DropdownMenuItem>
                );
              })
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setShowCreateListDialog(true)}>
              <Plus className="size-4" />
              New list
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {ask}
      {hasPlayButton && (
        <Button
          onClick={() => {
            if (!isLoggedIn) {
              toast(`Tonight you're playing ${game.name}! 🎲`);
              return;
            }
            setPrefill(null);
            setShowLogPlayDialog(true);
          }}
          data-fixed-action
          className={cn("max-md:right-4", mayAsk ? "max-md:left-[7.75rem]" : "max-md:left-4", bottom)}
        >
          {isLoggedIn ? "Log play" : "Let's play!"}
        </Button>
      )}

      {ownershipMenu}
    </>
  );

  return (
    <div className={cn("relative isolate min-h-screen", (hasPlayButton || mayAsk) && "max-md:pb-20")}>
      {mainImage && (
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[40rem] overflow-hidden md:h-[32rem] print:hidden">
          {/* A tiny source: it is only ever seen blurred */}
          <Image
            src={mainImage}
            alt=""
            fill
            sizes="64px"
            className="scale-125 object-cover opacity-20 blur-3xl saturate-125 dark:opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-background/25 to-background" />
        </div>
      )}

      <PageHeader
        back={parent}
        width="capped"
        className={cn(!scrolled && "bg-transparent")}
      >
        {headerActions}
      </PageHeader>

      <div className={cn(pageWidth("capped"), "pb-14")}>
        <GameHero game={game} image={mainImage} canFilterHome={canFilterHome} lentTo={lentTo} />

        {/* One column until lg, read in the order shown */}
        <div className="flex flex-col gap-10 lg:flex-row lg:gap-14">
          {hasMain && (
            <div className="flex min-w-0 flex-col gap-11 lg:flex-[2]">
            {(isLoggedIn || totalPlays > 0) && (
              <section>
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h2 className="text-lg font-semibold tracking-tight">Your plays</h2>
                  {totalPlays > 0 && (
                    <span className="text-sm text-muted-foreground">
                      {totalPlays} {totalPlays === 1 ? "play" : "plays"}
                    </span>
                  )}
                </div>
                {currentUser && <WaitingPlays userId={currentUser.id} gameId={game.id} />}
                <ul className="@container">
                  {plays.map((play) => (
                    <PlayRow
                      key={play.id}
                      play={play}
                      onPlayAgain={() => {
                        setPrefill(playAgain(play));
                        setShowLogPlayDialog(true);
                      }}
                      onEdit={canModifyPlay(play) ? () => setEditingPlay(play) : undefined}
                      onDelete={canModifyPlay(play) ? () => setDeletingPlay(play) : undefined}
                      onTrackGuest={currentUser?.role === "admin" ? setGuest : undefined}
                    />
                  ))}
                </ul>
                {plays.length < totalPlays && (
                  <LoadMore
                    shown={plays.length}
                    total={totalPlays}
                    noun="plays"
                    hasMore={hasMore}
                    loading={loadingPlays}
                    error={playsError}
                    onLoadMore={loadMore}
                  />
                )}
                {stats}
              </section>
            )}

            {hasRelated && (
              <div className="space-y-11">
                {game.isExpansion && <RelatedGames title="Works with" games={game.expandsGames} />}
                <RelatedGames
                  title="Requires"
                  games={game.requiredGames}
                  missing="Missing from collection"
                  missingClass="text-destructive"
                />
                {isLoggedIn && game.isExpansion && game.expandsGames.length === 0 && (
                  <p className="flex items-center gap-2 text-sm text-warning">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden />
                    Base game information not yet available. Try refreshing this game&apos;s details.
                  </p>
                )}
                {!game.isExpansion && <RelatedGames title="Expansions" games={game.expansions} />}
              </div>
            )}
            </div>
          )}

          <div
            className={cn(
              "flex min-w-0 flex-col gap-9",
              // Alone, it keeps to a readable width
              hasMain ? "lg:min-w-64 lg:flex-1" : "max-w-2xl"
            )}
          >
            {ownership}
            <GameAbout game={game} canFilterHome={canFilterHome} />
            {/* BoardGameGeek asks for its logo where its data is shown */}
            <a
              href={`https://boardgamegeek.com/boardgame/${game.id}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View on BoardGameGeek"
              className="inline-flex h-10 items-center gap-2 rounded-lg hover:opacity-80 print:hidden"
            >
              <Image src="/powered-by-bgg-rgb.svg" alt="" width={120} height={24} className="h-6 w-auto dark:hidden" />
              <Image src="/powered-by-bgg.svg" alt="" width={120} height={24} className="hidden h-6 w-auto dark:block" />
              <ExternalLink className="size-4 text-muted-foreground" aria-hidden />
            </a>
          </div>
        </div>
      </div>

      {/* Create List Dialog */}
      <CreateListDialog
        open={showCreateListDialog}
        onOpenChange={setShowCreateListDialog}
        onCreated={handleListCreated}
      />

      {/* Log Play Dialog */}
      <LogPlayDialog
        open={showLogPlayDialog}
        onOpenChange={setShowLogPlayDialog}
        gameId={game.id}
        gameName={game.name}
        gameImage={game.selectedThumbnail || game.thumbnail || game.image}
        prefill={prefill}
        onPlayLogged={() => {
          router.refresh();
        }}
        availableExpansions={availableExpansions}
      />

      {/* Edit Play Dialog */}
      {guest !== null && (
        <TrackGuestsDialog name={guest} onClose={() => setGuest(null)} onTracked={() => router.refresh()} />
      )}

      {editingPlay && (
        <EditPlayDialog
          open={!!editingPlay}
          onOpenChange={(open) => !open && setEditingPlay(null)}
          play={editingPlay}
          onPlayUpdated={() => {
            router.refresh();
          }}
          availableExpansions={availableExpansions}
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
            <AlertDialogTitle>Delete play?</AlertDialogTitle>
            <AlertDialogDescription>
              It cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ErrorNote error={deleteError} fallback="Failed to delete play" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeletePlay}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
