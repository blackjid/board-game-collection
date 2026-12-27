"use client";

import { useEffect, useState, useCallback, useRef, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { connectSocket, disconnectSocket, getSocket } from "@/lib/socket-client";
import type { PlayerInfo, SessionInfo } from "@/lib/socket-events";
import QRCodeModal from "@/components/QRCodeModal";
import SessionLobby from "@/components/SessionLobby";
import SessionResults from "@/components/SessionResults";
import type { TieBreakAction } from "@/components/TieBreak";
import { Icons } from "@/components/picker/icons";
import { ScrollScreen } from "@/components/picker/ScrollScreen";
import { CardStack, DeckProgress, VoteButton } from "@/components/picker/SwipeCard";
import { usePickerKeys } from "@/components/picker/usePickerKeys";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch, type ApiError } from "@/lib/api-client";
import { MUST_PLAY_LIMIT, type PickGame } from "@/lib/picker";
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

function PlayerProgressBar({ players, totalGames }: { players: PlayerInfo[]; totalGames: number }) {
  return (
    <div className="flex items-center gap-2 flex-wrap justify-center">
      {players.map((player) => (
        <div
          key={player.id}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs ${
            player.status === "done"
              ? "bg-emerald-500/20 text-emerald-400"
              : "bg-stone-800 text-stone-400"
          }`}
        >
          <span className="font-medium">{player.name}</span>
          {player.status === "done" ? (
            <span className="w-4 h-4">{Icons.check}</span>
          ) : (
            <span className="text-stone-400">{player.progress}/{totalGames}</span>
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
        router.push(`/pick/join?code=${code}`);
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
        router.push("/pick");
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
    router.push("/");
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
      <div className="dark h-dvh w-full bg-black flex items-center justify-center">
        <div className="text-center">
          {!error && (
            <>
              <div className="w-16 h-16 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-6" />
              <p className="text-stone-400 text-lg">Loading session...</p>
            </>
          )}
          {error && (
            <div role="alert" className="px-6">
              <p className="text-red-400 mb-3">{error}</p>
              <button
                onClick={() => {
                  setError("");
                  load();
                  if (completed) loadResults();
                }}
                className="bg-stone-800 hover:bg-stone-700 text-stone-300 px-6 py-2 rounded-full"
              >
                Retry
              </button>
              <Link href="/" className="block mt-4 text-stone-400 hover:text-white text-sm underline">
                Back to collection
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`dark relative h-dvh w-full min-w-0 bg-black text-white ${phase === "results" ? "overflow-y-auto" : "overflow-hidden"}`} style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      {/* Background */}
      <div className="absolute inset-0 bg-gradient-to-b from-blue-900/10 via-black to-black" />

      {/* Exit button */}
      <Link
        href="/"
        className="absolute top-4 right-4 z-50 bg-white/10 backdrop-blur-md w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/20 transition-all"
        style={{ top: "calc(1rem + env(safe-area-inset-top))" }}
        title="Exit to collection"
        aria-label="Exit to collection"
      >
        <span className="w-5 h-5 text-stone-400 hover:text-white">{Icons.x}</span>
      </Link>

      {/* Action errors */}
      {error && (
        <button
          role="alert"
          onClick={() => setError("")}
          // At the top, below the exit button: the vote buttons are at the bottom
          className="absolute left-4 right-4 z-50 mx-auto max-w-sm bg-red-950 border border-red-500/50 rounded-xl p-4 text-red-300 text-sm"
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
          <div className="h-full flex flex-col pt-14 sm:pt-0 short:pt-0">
            {/* Header with player progress */}
            <div className="p-4 short:py-1 short:px-14 flex flex-col gap-2 short:gap-1 items-center">
              <div className="flex items-center gap-2 text-stone-400 text-sm">
                <span className="w-4 h-4">{Icons.users}</span>
                Session {code}
              </div>
              {/* A big group must not push the card off a short screen */}
              <div className="short:max-h-16 short:overflow-y-auto">
                <PlayerProgressBar players={players} totalGames={games.length} />
              </div>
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
                  <h2 className="text-2xl font-bold mb-2">You&apos;re Done!</h2>
                  <p className="text-stone-400 mb-6">No games left to vote on.</p>
                  <button
                    onClick={markPlayerDone}
                    className="bg-amber-500 hover:bg-amber-400 text-black px-8 py-3 rounded-full font-bold"
                  >
                    Finish
                  </button>
                </div>
              </div>
            </CardStack>

            {/* Action buttons */}
            {currentIndex < games.length && (
              <div className="px-4 py-3 sm:p-6 short:py-1">
                <div className="flex items-center justify-center gap-6 sm:gap-8">
                  <VoteButton
                    tone="nope"
                    label="Nope"
                    size={["w-16 h-16 sm:w-20 sm:h-20 short:w-12 short:h-12", "w-8 h-8 sm:w-10 sm:h-10 short:w-6 short:h-6"]}
                    onClick={handleSwipeLeft}
                  >
                    {Icons.x}
                  </VoteButton>
                  <VoteButton
                    tone="pick"
                    label="Must play"
                    size={["w-14 h-14 sm:w-16 sm:h-16 short:w-11 short:h-11", "w-6 h-6 sm:w-8 sm:h-8 short:w-5 short:h-5"]}
                    onClick={handleMustPlay}
                    disabled={mustPlaysLeft === 0}
                  >
                    {Icons.star}
                  </VoteButton>
                  <VoteButton
                    tone="maybe"
                    label="Maybe"
                    size={["w-16 h-16 sm:w-20 sm:h-20 short:w-12 short:h-12", "w-8 h-8 sm:w-10 sm:h-10 short:w-6 short:h-6"]}
                    onClick={handleSwipeRight}
                  >
                    {Icons.heart}
                  </VoteButton>
                </div>
                <p className="mt-2 short:mt-1 text-center text-stone-400 text-xs">
                  {mustPlaysLeft} &ldquo;Must play&rdquo; left
                  <span className="hidden sm:inline">. Arrows: Left = Nope, Up = Must play, Right = Maybe</span>
                </p>
                {/* Done early button */}
                <button
                  onClick={markPlayerDone}
                  className="mt-4 short:mt-1 mx-auto block text-stone-400 hover:text-amber-400 text-sm transition-colors"
                >
                  Done picking? Finish now →
                </button>
              </div>
            )}

            <DeckProgress index={currentIndex} total={games.length} />

            {/* End session button (host only) */}
            {isHost && (
              <div className="px-6 pb-4 short:pb-1">
                <button
                  onClick={handleEndSession}
                  className="w-full bg-stone-800 hover:bg-stone-700 text-stone-400 py-3 short:py-1.5 rounded-xl font-medium transition-colors"
                >
                  End Session & Show Results
                </button>
              </div>
            )}
          </div>
        )}

        {/* WAITING PHASE */}
        {phase === "waiting" && (
          <ScrollScreen>
            <div className="text-center">
              <div className="w-16 h-16 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-6" />
              <h2 className="text-2xl font-bold text-white mb-4">You&apos;re Done!</h2>
              <p className="text-stone-400 mb-8">Waiting for other players to finish...</p>

              <PlayerProgressBar players={players} totalGames={games.length} />

              {isHost && (
                <button
                  onClick={handleEndSession}
                  className="mt-8 bg-amber-500 hover:bg-amber-400 text-black px-8 py-4 rounded-full font-bold transition-colors"
                >
                  End Session & Show Results
                </button>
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
