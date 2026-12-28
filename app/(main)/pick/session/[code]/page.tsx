"use client";

import { useEffect, useState, useCallback, useRef, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, Heart, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { connectSocket, disconnectSocket, getSocket } from "@/lib/socket-client";
import type { PlayerInfo, SessionInfo } from "@/lib/socket-events";
import QRCodeModal from "@/components/QRCodeModal";
import SessionLobby from "@/components/SessionLobby";
import SessionResults from "@/components/SessionResults";
import type { TieBreakAction } from "@/components/TieBreak";
import { BIG_BUTTON, SOLID, ScrollScreen } from "@/components/picker/ScrollScreen";
import { CardStack, DeckProgress, VoteButton } from "@/components/picker/SwipeCard";
import { usePickerKeys } from "@/components/picker/usePickerKeys";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch, type ApiError } from "@/lib/api-client";
import { MUST_PLAY_LIMIT, type PickGame } from "@/lib/picker";
import { useBack } from "@/lib/use-back";
import { cn } from "@/lib/utils";
import type { TieBreakInfo } from "@/lib/pick-sessions";

// ============================================================================
// TYPES
// ============================================================================

interface GameResult {
  id: string;
  name: string;
  image: string | null;
  rating: number | null;
  likes: number;
  picks: number;
  skips: number;
  likedBy: string[];
  pickedBy: string[];
  isUnanimous: boolean;
}

interface ResultsData {
  unanimousMatches: GameResult[];
  rankedResults: GameResult[];
  tieBreak?: TieBreakInfo | null;
}

type SessionPhase = "loading" | "lobby" | "picking" | "waiting" | "results";

// The second tap of a double tap must not vote on the card that comes next
const DOUBLE_TAP_MS = 250;

// Which player this tab is (public id; the secret is an httpOnly cookie)
function storedPlayerId(code: string): string | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(`player_${code}`) ?? "null")?.playerId;
  } catch {
    return undefined;
  }
}

// ============================================================================
// PLAYER PROGRESS BAR
// ============================================================================

function PlayerProgressBar({
  players,
  totalGames,
  row = false,
}: {
  players: PlayerInfo[];
  totalGames: number;
  /** One line that scrolls sideways, for the header of the deck */
  row?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex w-full items-center gap-2 justify-center-safe",
        row ? "overflow-x-auto" : "flex-wrap"
      )}
    >
      {players.map((player) => (
        <div
          key={player.id}
          className={cn(
            "flex max-w-full shrink-0 items-center gap-2 px-3 py-1.5 rounded-full text-xs",
            player.status === "done" ? "bg-success/10 text-success" : "bg-muted"
          )}
        >
          <span className={cn("truncate font-medium", row && "max-w-32")}>{player.name}</span>
          {player.status === "done" ? (
            <Check className="size-4 shrink-0" />
          ) : (
            <span className="text-muted-foreground tabular-nums">{player.progress}/{totalGames}</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// MAIN SESSION PAGE COMPONENT
// ============================================================================

interface PageParams {
  code: string;
}

export default function SessionPage({ params }: { params: Promise<PageParams> }) {
  const { code } = use(params);
  const router = useRouter();
  // Out of the picker: to where it was opened, or home for a guest
  const exit = useBack({ href: "/", label: "Games" }, /^\/pick/);

  // Everything is derived from server state, so a refresh, a late join and a
  // reconnect all land in the right place
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  const [games, setGames] = useState<PickGame[]>([]);
  const [results, setResults] = useState<
    (ResultsData & { players: PlayerInfo[]; session: { totalVoters: number } }) | null
  >(null);
  const [playerId, setPlayerId] = useState<string>("");
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [mustPlayIds, setMustPlayIds] = useState<Set<string>>(new Set());
  // Set only when the deck left matching games out
  const [matchedGames, setMatchedGames] = useState<number>();
  const [error, setError] = useState("");
  const [showQR, setShowQR] = useState(false);

  const updateCount = useRef(0);
  const voting = useRef(false);
  const lastVote = useRef(0);
  const finished = useRef(false);
  const resultsRequest = useRef(0);

  const applySession = useCallback((next: SessionInfo) => {
    updateCount.current++;
    // Nothing reopens a finished session; its host can still change
    setSessionInfo((prev) => (prev?.status === "completed" && next.status !== "completed" ? prev : next));
  }, []);

  // A promise chain, so it is visible that state is only set once it answers
  const load = useCallback(() => {
    const seenUpdates = updateCount.current;
    const hint = storedPlayerId(code);
    return apiFetch<{
        me: { playerId: string; votedGameIds: string[]; mustPlayIds?: string[] } | null;
        session: Omit<SessionInfo, "totalGames" | "players"> & { filters?: { matched?: number } };
        players: PlayerInfo[];
        games: PickGame[];
    }>(`/api/pick/sessions/${code}${hint ? `?playerId=${encodeURIComponent(hint)}` : ""}`).then((data) => {
      if (!data.me && data.session.status === "active") {
        router.replace(`/pick/join?code=${code}`);
        return;
      }
      if (data.me) {
        setPlayerId(data.me.playerId);
        // Votes are never removed, so merging is safe against stale responses
        const { votedGameIds, mustPlayIds = [] } = data.me;
        setVotedIds((prev) => new Set([...prev, ...votedGameIds]));
        setMustPlayIds((prev) => new Set([...prev, ...mustPlayIds]));
      }
      setMatchedGames(data.session.filters?.matched);
      setGames(data.games);
      // A socket update that arrived meanwhile is newer than this response
      if (seenUpdates === updateCount.current) {
        applySession({
          code: data.session.code,
          hostName: data.session.hostName,
          status: data.session.status,
          startedAt: data.session.startedAt,
          totalGames: data.games.length,
          players: data.players,
        });
      }
    }).catch((err) => {
      if ((err as ApiError).status === 404) {
        router.replace("/pick");
        return;
      }
      console.error("Failed to load session:", err);
      setError("Failed to load the session. Check your connection and try again.");
    });
  }, [code, router, applySession]);

  useEffect(() => {
    load();
  }, [load]);

  const loadResults = useCallback(() => {
    // Updates can arrive close together: only the newest answer counts
    const request = ++resultsRequest.current;
    return apiFetch<NonNullable<typeof results>>(`/api/pick/sessions/${code}/results`)
      .then((data) => {
        if (request === resultsRequest.current) setResults(data);
      })
      .catch((err) => {
        if (request !== resultsRequest.current) return;
        console.error("Failed to load results:", err);
        setError("Failed to load the results. Check your connection and try again.");
      });
  }, [code]);

  // Join the session's room on every (re)connect and catch up on missed updates
  useEffect(() => {
    if (!playerId) return;
    const socket = getSocket();

    let retry: ReturnType<typeof setTimeout> | undefined;

    const join = () => socket.emit("join-session", { sessionCode: code, playerId });
    const handleConnect = () => {
      join();
      load().then(() => {
        // A tie-break may have moved on while we were away
        if (finished.current) loadResults();
      });
    };
    const handleError = ({ message, retry: transient }: { message: string; retry?: boolean }) => {
      if (!transient) return setError(message);
      clearTimeout(retry);
      retry = setTimeout(join, 2000);
    };

    socket.on("connect", handleConnect);
    socket.on("session-update", applySession);
    socket.on("results-update", loadResults);
    socket.on("error", handleError);
    if (socket.connected) handleConnect();
    else connectSocket();

    return () => {
      clearTimeout(retry);
      socket.off("connect", handleConnect);
      socket.off("session-update", applySession);
      socket.off("results-update", loadResults);
      socket.off("error", handleError);
      disconnectSocket();
    };
  }, [code, playerId, load, applySession, loadResults]);

  const completed = sessionInfo?.status === "completed";
  useEffect(() => {
    finished.current = completed;
    if (completed) loadResults();
  }, [completed, loadResults]);

  const players = (completed ? results?.players : sessionInfo?.players) ?? [];
  const me = sessionInfo?.players.find((p) => p.id === playerId);
  const isHost = me?.isHost ?? false;

  // Resume at the first game without a vote
  const nextIndex = games.findIndex((g) => !votedIds.has(g.id));
  const currentIndex = nextIndex === -1 ? games.length : nextIndex;

  const phase: SessionPhase = completed
    ? results ? "results" : "loading"
    : !sessionInfo || !me ? "loading"
    : !sessionInfo.startedAt ? "lobby"
    : me.status === "done" ? "waiting"
    : "picking";

  // POST a session action; shows the server's error and resyncs if it fails
  const post = useCallback(async (action: string, body: object = {}) => {
    setError("");
    try {
      const data = await apiFetch<{ session?: SessionInfo } | null>(
        `/api/pick/sessions/${code}/${action}`,
        { method: "POST", body: { playerId, ...body } }
      );
      if (data?.session) applySession(data.session);
      return true;
    } catch (err) {
      // Players need no account: show the server's words, not "log in again"
      const { message, status } = err as ApiError;
      setError(message);
      if (status) load();
      return false;
    }
  }, [code, playerId, load, applySession]);

  const mustPlaysLeft = Math.max(0, MUST_PLAY_LIMIT - mustPlayIds.size);

  // Handle swipe actions: nope, maybe, and the limited "must play"
  const handleSwipe = useCallback(async (decision: "like" | "skip" | "pick") => {
    const game = games[currentIndex];
    if (!game || voting.current || Date.now() - lastVote.current < DOUBLE_TAP_MS) return;

    lastVote.current = Date.now();
    voting.current = true;
    if (await post("vote", { gameId: game.id, decision })) {
      setVotedIds((prev) => new Set(prev).add(game.id));
      if (decision === "pick") setMustPlayIds((prev) => new Set(prev).add(game.id));
    }
    voting.current = false;
  }, [currentIndex, games, post]);

  const handleSwipeLeft = useCallback(() => handleSwipe("skip"), [handleSwipe]);
  const handleSwipeRight = useCallback(() => handleSwipe("like"), [handleSwipe]);

  const handleMustPlay = useCallback(async () => {
    if (mustPlaysLeft > 0) await handleSwipe("pick");
  }, [mustPlaysLeft, handleSwipe]);

  usePickerKeys(phase === "picking", {
    ArrowLeft: handleSwipeLeft,
    ArrowRight: handleSwipeRight,
    ArrowUp: handleMustPlay,
  });

  const markPlayerDone = () => post("complete");
  const handleStartPicking = () => post("start");
  const [confirm, confirmDialog] = useConfirm();
  const handleEndSession = async () => {
    const confirmed = await confirm({
      title: "End the session?",
      description: "Everyone stops voting and the results are shown. This cannot be undone.",
      confirmLabel: "End session",
      destructive: true,
    });
    if (confirmed) await post("end");
  };

  const handleTieBreak = async (action: TieBreakAction, gameId?: string) => {
    await post("tiebreak", { action, gameId });
    await loadResults();
  };

  const handleClose = () => {
    if (!exit.go()) router.replace(exit.href);
  };

  // Lock body scroll
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    const originalPosition = document.body.style.position;
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.width = "100%";

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.position = originalPosition;
    };
  }, []);

  if (phase === "loading") {
    return (
      <div className="h-dvh w-full bg-background text-foreground flex items-center justify-center">
        <div className="text-center">
          {!error && (
            <>
              <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-6" />
              <p className="text-muted-foreground text-lg">Loading session...</p>
            </>
          )}
          {error && (
            <div role="alert" className="px-6">
              <p className="text-destructive mb-4">{error}</p>
              <Button
                onClick={() => {
                  setError("");
                  load();
                  if (completed) loadResults();
                }}
                className={BIG_BUTTON}
              >
                Retry
              </Button>
              <Button variant="link" render={<Link href={exit.href} onClick={exit.onClick} />} className="mx-auto mt-3 flex h-11 w-fit text-muted-foreground underline">
                Exit the picker
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`relative h-dvh w-full min-w-0 bg-background text-foreground ${phase === "results" ? "overflow-y-auto" : "overflow-hidden"}`} style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      {/* Exit button */}
      <Button
        variant="outline"
        size="icon"
        render={<Link href={exit.href} onClick={exit.onClick} />}
        className={`absolute right-4 z-50 size-11 ${SOLID}`}
        style={{ top: "calc(1rem + env(safe-area-inset-top))" }}
        title="Exit the picker"
        aria-label="Exit the picker"
      >
        <X />
      </Button>

      {/* Action errors */}
      {error && (
        <button
          role="alert"
          onClick={() => setError("")}
          // At the top, below the exit button: the vote buttons are at the bottom
          className="absolute left-4 right-4 z-50 mx-auto max-w-sm bg-card border border-destructive rounded-xl p-4 text-destructive text-sm shadow-xl"
          style={{ top: "calc(4.5rem + env(safe-area-inset-top))" }}
        >
          {error}
        </button>
      )}

      {/* Gone once someone else has ended the session */}
      {!completed && confirmDialog}

      {/* QR Modal */}
      {showQR && (
        <QRCodeModal sessionCode={code} onClose={() => setShowQR(false)} />
      )}

      {/* Main content */}
      <div className="relative z-10 h-full">
        {/* LOBBY PHASE */}
        {phase === "lobby" && sessionInfo && (
          <SessionLobby
            sessionCode={code}
            players={players}
            totalGames={games.length}
            matchedGames={matchedGames}
            isHost={isHost}
            onShowQR={() => setShowQR(true)}
            onStartPicking={handleStartPicking}
          />
        )}

        {/* PICKING PHASE */}
        {phase === "picking" && (
          <div className="h-full flex flex-col">
            {/* Header with player progress, between the edges the exit button uses */}
            <div className="p-4 short:py-2 px-16 flex flex-col gap-2 short:gap-1 items-center">
              <div className="text-muted-foreground text-sm">
                Session {code} · {players.filter((p) => p.status === "done").length} of{" "}
                {players.length} done
              </div>
              <PlayerProgressBar players={players} totalGames={games.length} row />
            </div>

            <p aria-live="polite" className="sr-only">
              {games[currentIndex]
                ? `Now showing ${games[currentIndex].name}. Must plays left: ${mustPlaysLeft}.`
                : "No games left to vote on."}
            </p>

            <CardStack
              games={games}
              index={currentIndex}
              onSwipeLeft={handleSwipeLeft}
              onSwipeRight={handleSwipeRight}
              onSwipeUp={mustPlaysLeft > 0 ? handleMustPlay : undefined}
              upLabel="Must play"
            >
              <div className="flex items-center justify-center h-full">
                <div className="text-center px-6">
                  <h2 className="text-2xl font-semibold mb-2">You&apos;re Done!</h2>
                  <p className="text-muted-foreground mb-6">No games left to vote on.</p>
                  <Button onClick={markPlayerDone} className={`${BIG_BUTTON} px-10`}>
                    Finish
                  </Button>
                </div>
              </div>
            </CardStack>

            {/* Action buttons */}
            {currentIndex < games.length && (
              <div className="px-4 py-2 sm:py-4 short:py-1">
                <div className="flex items-center justify-center gap-5 sm:gap-6">
                  <VoteButton
                    tone="nope"
                    label="Nope"
                    size={["size-16 short:size-12", "size-8 short:size-6"]}
                    onClick={handleSwipeLeft}
                  >
                    <X className="size-full" />
                  </VoteButton>
                  <VoteButton
                    tone="pick"
                    label="Must play"
                    size={["size-14 short:size-11", "size-6 short:size-5"]}
                    onClick={handleMustPlay}
                    disabled={mustPlaysLeft === 0}
                  >
                    <Star className="size-full fill-current" />
                  </VoteButton>
                  <VoteButton
                    tone="maybe"
                    label="Maybe"
                    size={["size-16 short:size-12", "size-8 short:size-6"]}
                    onClick={handleSwipeRight}
                  >
                    <Heart className="size-full fill-current" />
                  </VoteButton>
                </div>
                <p className="mt-2 short:mt-1 text-center text-muted-foreground text-xs">
                  {mustPlaysLeft} &ldquo;Must play&rdquo; left
                  <span className="hidden sm:inline">. Arrows: Left = Nope, Up = Must play, Right = Maybe</span>
                </p>
              </div>
            )}

            <DeckProgress index={currentIndex} total={games.length} />

            {/* The quiet ways out */}
            <div className="flex flex-wrap justify-center gap-x-2 px-4 pb-3 short:pb-1">
              {currentIndex < games.length && (
                <Button variant="ghost" onClick={markPlayerDone} className="h-10 text-muted-foreground">
                  Done picking? Finish now →
                </Button>
              )}
              {isHost && (
                <Button variant="ghost" onClick={handleEndSession} className="h-10 text-muted-foreground">
                  End Session & Show Results
                </Button>
              )}
            </div>
          </div>
        )}

        {/* WAITING PHASE */}
        {phase === "waiting" && (
          <ScrollScreen>
            <div className="w-full max-w-sm text-center">
              <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-6" />
              <h2 className="text-2xl font-semibold mb-2">You&apos;re Done!</h2>
              <p className="text-muted-foreground mb-8">Waiting for other players to finish...</p>

              <PlayerProgressBar players={players} totalGames={games.length} />

              {isHost && (
                <Button onClick={handleEndSession} className={`${BIG_BUTTON} mt-8 w-full`}>
                  End Session & Show Results
                </Button>
              )}
            </div>
          </ScrollScreen>
        )}

        {/* RESULTS PHASE */}
        {phase === "results" && results && (
          <SessionResults
            sessionCode={code}
            players={players}
            voterCount={results.session.totalVoters}
            unanimousMatches={results.unanimousMatches}
            rankedResults={results.rankedResults}
            tieBreak={results.tieBreak}
            playerId={playerId}
            isHost={isHost}
            onTieBreak={handleTieBreak}
            onClose={handleClose}
          />
        )}
      </div>
    </div>
  );
}
