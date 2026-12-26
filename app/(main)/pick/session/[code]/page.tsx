"use client";

import { useEffect, useState, useCallback, useRef, use } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { connectSocket, disconnectSocket, getSocket } from "@/lib/socket-client";
import type { PlayerInfo, SessionInfo } from "@/lib/socket-events";
import QRCodeModal from "@/components/QRCodeModal";
import SessionLobby from "@/components/SessionLobby";
import SessionResults from "@/components/SessionResults";
import { apiFetch, type ApiError } from "@/lib/api-client";

// ============================================================================
// TYPES
// ============================================================================

interface GameData {
  id: string;
  name: string;
  yearPublished: number | null;
  image: string | null;
  description: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  rating: number | null;
  minAge: number | null;
  isExpansion: boolean;
  categories: string[];
  mechanics: string[];
}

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
}

type SessionPhase = "loading" | "lobby" | "picking" | "waiting" | "results";

// Which player this tab is (public id; the secret is an httpOnly cookie)
function storedPlayerId(code: string): string | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(`player_${code}`) ?? "null")?.playerId;
  } catch {
    return undefined;
  }
}

// ============================================================================
// SVG ICONS
// ============================================================================

const Icons = {
  dice: (
    <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" />
      <circle cx="16" cy="8" r="1.5" fill="currentColor" />
      <circle cx="8" cy="16" r="1.5" fill="currentColor" />
      <circle cx="16" cy="16" r="1.5" fill="currentColor" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  ),
  users: (
    <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  clock: (
    <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  ),
  star: (
    <svg className="w-full h-full" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  ),
  x: (
    <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  heart: (
    <svg className="w-full h-full" viewBox="0 0 24 24" fill="currentColor">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  ),
  arrowLeft: (
    <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  ),
  check: (
    <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
};

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function getRatingColor(rating: number): string {
  const clampedRating = Math.max(4, Math.min(8, rating));
  const normalized = (clampedRating - 4) / 4;
  if (normalized < 0.5) {
    const t = normalized * 2;
    return `rgb(220, ${Math.round(80 + t * 140)}, ${Math.round(60 - t * 20)})`;
  } else {
    const t = (normalized - 0.5) * 2;
    return `rgb(${Math.round(220 - t * 140)}, ${Math.round(180 + t * 20)}, ${Math.round(40 + t * 40)})`;
  }
}

// ============================================================================
// GAME CARD DISPLAY COMPONENT
// ============================================================================

interface GameCardDisplayProps {
  game: GameData;
  swipeIndicators?: {
    showLike: boolean;
    showNope: boolean;
    showPick: boolean;
  };
}

function GameCardDisplay({ game, swipeIndicators }: GameCardDisplayProps) {
  return (
    <div className="h-full flex flex-col bg-gradient-to-b from-stone-800 to-stone-900 rounded-2xl overflow-hidden">
      {/* Game Image */}
      <div className="aspect-[4/3] relative bg-stone-800 overflow-hidden">
        {game.image ? (
          <>
            <div className="absolute inset-0 overflow-hidden">
              <Image
                src={game.image}
                alt=""
                aria-hidden="true"
                fill
                sizes="500px"
                className="object-cover blur-3xl saturate-150 opacity-80 scale-[3]"
                draggable={false}
              />
            </div>
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-black/20" />
            <Image
              src={game.image}
              alt={game.name}
              fill
              sizes="(max-width: 640px) 100vw, 500px"
              className="object-contain z-10 drop-shadow-lg"
              draggable={false}
            />
          </>
        ) : (
          <div className="w-full h-full bg-stone-700 flex items-center justify-center text-stone-500">
            <span className="w-8 h-8">{Icons.dice}</span>
          </div>
        )}

        {/* Swipe indicators */}
        {swipeIndicators?.showLike && (
          <div className="absolute inset-0 bg-emerald-500/20 z-20 flex items-center justify-center pointer-events-none">
            <div className="bg-emerald-500/90 backdrop-blur-sm text-white px-6 py-3 rounded-2xl flex items-center gap-3">
              <span className="w-8 h-8">{Icons.heart}</span>
              <span className="text-2xl font-bold">Maybe</span>
            </div>
          </div>
        )}
        {swipeIndicators?.showNope && (
          <div className="absolute inset-0 bg-red-500/20 z-20 flex items-center justify-center pointer-events-none">
            <div className="bg-red-500/90 backdrop-blur-sm text-white px-6 py-3 rounded-2xl flex items-center gap-3">
              <span className="w-8 h-8">{Icons.x}</span>
              <span className="text-2xl font-bold">Nope</span>
            </div>
          </div>
        )}
        {swipeIndicators?.showPick && (
          <div className="absolute inset-0 bg-amber-500/30 z-20 flex items-center justify-center pointer-events-none">
            <div className="bg-amber-500 text-black px-8 py-4 rounded-2xl flex items-center gap-3 shadow-xl">
              <span className="w-8 h-8">{Icons.star}</span>
              <span className="text-2xl font-black">This one!</span>
            </div>
          </div>
        )}

        {game.isExpansion && (
          <div className="absolute top-3 left-3 bg-purple-600 text-white px-2 py-0.5 rounded-full text-xs font-bold z-20">
            Expansion
          </div>
        )}
      </div>

      {/* Game Info */}
      <div className="p-5 flex flex-col items-center text-center flex-1">
        <div className="mb-3">
          <h2 className="text-2xl font-black text-white mb-1">{game.name}</h2>
          {game.yearPublished && (
            <p className="text-stone-500 text-sm">{game.yearPublished}</p>
          )}
        </div>

        <div className="mt-auto">
          <div className="flex flex-wrap gap-1.5 justify-center items-center mb-3">
            {game.rating && (
              <span
                className="px-3 py-1 rounded-full flex items-center gap-1.5 font-black text-base shadow-md"
                style={{
                  backgroundColor: getRatingColor(game.rating),
                  boxShadow: `0 2px 12px ${getRatingColor(game.rating)}50`,
                }}
              >
                <span className="w-4 h-4">{Icons.star}</span>
                {game.rating.toFixed(1)}
              </span>
            )}
            {game.minPlayers && game.maxPlayers && (
              <span className="bg-white/5 text-stone-400 px-2 py-1 rounded-full text-xs flex items-center gap-1">
                <span className="w-3 h-3">{Icons.users}</span>
                {game.minPlayers === game.maxPlayers ? game.minPlayers : `${game.minPlayers}-${game.maxPlayers}`}
              </span>
            )}
            {(game.minPlaytime || game.maxPlaytime) && (
              <span className="bg-white/5 text-stone-400 px-2 py-1 rounded-full text-xs flex items-center gap-1">
                <span className="w-3 h-3">{Icons.clock}</span>
                {game.minPlaytime || game.maxPlaytime}m
              </span>
            )}
          </div>

          {game.categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5 justify-center">
              {game.categories.slice(0, 3).map((cat, i) => (
                <span key={i} className="bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded text-xs">
                  {cat}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SWIPE CARD COMPONENT
// ============================================================================

interface SwipeCardProps {
  game: GameData;
  onSwipeLeft: () => Promise<void>;
  onSwipeRight: () => Promise<void>;
  isTop: boolean;
}

function SwipeCard({ game, onSwipeLeft, onSwipeRight, isTop }: SwipeCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });

  const handleStart = useCallback((clientX: number, clientY: number) => {
    if (!isTop) return;
    setIsDragging(true);
    setStartPos({ x: clientX, y: clientY });
  }, [isTop]);

  const handleMove = useCallback((clientX: number, clientY: number) => {
    if (!isDragging) return;
    setPosition({
      x: clientX - startPos.x,
      y: clientY - startPos.y,
    });
  }, [isDragging, startPos]);

  const handleEnd = useCallback(async () => {
    if (!isDragging) return;
    setIsDragging(false);

    const threshold = 100;

    if (position.x > threshold) {
      await onSwipeRight();
    } else if (position.x < -threshold) {
      await onSwipeLeft();
    }
    // A successful vote unmounts this card; otherwise it snaps back
    setPosition({ x: 0, y: 0 });
  }, [isDragging, position, onSwipeLeft, onSwipeRight]);

  const handleMouseDown = (e: React.MouseEvent) => handleStart(e.clientX, e.clientY);
  const handleMouseMove = (e: React.MouseEvent) => handleMove(e.clientX, e.clientY);
  const handleMouseUp = () => handleEnd();
  const handleMouseLeave = () => { if (isDragging) handleEnd(); };

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    handleStart(touch.clientX, touch.clientY);
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    handleMove(touch.clientX, touch.clientY);
  };
  const handleTouchEnd = () => handleEnd();

  const rotation = position.x * 0.1;
  const opacity = isTop ? 1 : 0.5;
  const scale = isTop ? 1 : 0.95;

  const showLike = position.x > 50;
  const showNope = position.x < -50;

  return (
    <div
      ref={cardRef}
      className={`absolute inset-0 shadow-2xl cursor-grab active:cursor-grabbing transition-transform ${isDragging ? "" : "duration-300"}`}
      style={{
        transform: `translate(${position.x}px, ${position.y}px) rotate(${rotation}deg) scale(${scale})`,
        opacity,
        zIndex: isTop ? 10 : 5,
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <GameCardDisplay game={game} swipeIndicators={{ showLike, showNope, showPick: false }} />
    </div>
  );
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
            <span className="text-stone-500">{player.progress}/{totalGames}</span>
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
  const [games, setGames] = useState<GameData[]>([]);
  const [results, setResults] = useState<
    (ResultsData & { players: PlayerInfo[]; session: { totalVoters: number } }) | null
  >(null);
  const [playerId, setPlayerId] = useState<string>("");
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [showQR, setShowQR] = useState(false);

  const updateCount = useRef(0);
  const voting = useRef(false);

  const applySession = useCallback((next: SessionInfo) => {
    updateCount.current++;
    setSessionInfo((prev) => (prev?.status === "completed" ? prev : next));
  }, []);

  const load = useCallback(async () => {
    const seenUpdates = updateCount.current;
    try {
      const hint = storedPlayerId(code);
      const data = await apiFetch<{
        me: { playerId: string; votedGameIds: string[] } | null;
        session: Omit<SessionInfo, "totalGames" | "players">;
        players: PlayerInfo[];
        games: GameData[];
      }>(`/api/pick/sessions/${code}${hint ? `?playerId=${encodeURIComponent(hint)}` : ""}`);

      if (!data.me && data.session.status === "active") {
        router.push(`/pick/join?code=${code}`);
        return;
      }
      if (data.me) {
        setPlayerId(data.me.playerId);
        // Votes are never removed, so merging is safe against stale responses
        const { votedGameIds } = data.me;
        setVotedIds((prev) => new Set([...prev, ...votedGameIds]));
      }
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
    } catch (err) {
      if ((err as ApiError).status === 404) {
        router.push("/pick");
        return;
      }
      console.error("Failed to load session:", err);
      setError("Failed to load the session. Check your connection and try again.");
    }
  }, [code, router, applySession]);

  useEffect(() => {
    load();
  }, [load]);

  // Join the session's room on every (re)connect and catch up on missed updates
  useEffect(() => {
    if (!playerId) return;
    const socket = getSocket();

    let retry: ReturnType<typeof setTimeout> | undefined;

    const join = () => socket.emit("join-session", { sessionCode: code, playerId });
    const handleConnect = () => {
      join();
      load();
    };
    const handleError = ({ message, retry: transient }: { message: string; retry?: boolean }) => {
      if (!transient) return setError(message);
      clearTimeout(retry);
      retry = setTimeout(join, 2000);
    };

    socket.on("connect", handleConnect);
    socket.on("session-update", applySession);
    socket.on("error", handleError);
    if (socket.connected) handleConnect();
    else connectSocket();

    return () => {
      clearTimeout(retry);
      socket.off("connect", handleConnect);
      socket.off("session-update", applySession);
      socket.off("error", handleError);
      disconnectSocket();
    };
  }, [code, playerId, load, applySession]);

  const loadResults = useCallback(async () => {
    try {
      setResults(await apiFetch(`/api/pick/sessions/${code}/results`));
    } catch (err) {
      console.error("Failed to load results:", err);
      setError("Failed to load the results. Check your connection and try again.");
    }
  }, [code]);

  const completed = sessionInfo?.status === "completed";
  useEffect(() => {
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

  // Handle swipe actions (collaborative mode only uses like/skip)
  const handleSwipe = useCallback(async (decision: "like" | "skip") => {
    const game = games[currentIndex];
    if (!game || voting.current) return;

    voting.current = true;
    if (await post("vote", { gameId: game.id, decision })) {
      setVotedIds((prev) => new Set(prev).add(game.id));
    }
    voting.current = false;
  }, [currentIndex, games, post]);

  const handleSwipeLeft = useCallback(() => handleSwipe("skip"), [handleSwipe]);
  const handleSwipeRight = useCallback(() => handleSwipe("like"), [handleSwipe]);

  // Handle keyboard navigation (only left/right in collaborative mode)
  useEffect(() => {
    if (phase !== "picking") return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") handleSwipeLeft();
      if (e.key === "ArrowRight") handleSwipeRight();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [phase, handleSwipeLeft, handleSwipeRight]);

  const markPlayerDone = () => post("complete");
  const handleStartPicking = () => post("start");
  const handleEndSession = () => post("end");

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
      <div className="h-dvh w-full bg-black flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-6" />
          <p className="text-stone-400 text-lg">Loading session...</p>
          {error && (
            <div role="alert" className="mt-4 px-6">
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
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`relative h-dvh w-full min-w-0 bg-black text-white ${phase === "results" ? "overflow-y-auto" : "overflow-hidden"}`} style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      {/* Background */}
      <div className="absolute inset-0 bg-gradient-to-b from-blue-900/10 via-black to-black" />

      {/* Exit button */}
      <Link
        href="/"
        className="absolute top-4 right-4 z-50 bg-white/10 backdrop-blur-md w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/20 transition-all"
        style={{ top: "calc(1rem + env(safe-area-inset-top))" }}
        title="Exit to collection"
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
            isHost={isHost}
            onShowQR={() => setShowQR(true)}
            onStartPicking={handleStartPicking}
          />
        )}

        {/* PICKING PHASE */}
        {phase === "picking" && (
          <div className="h-full flex flex-col pt-14 sm:pt-0">
            {/* Header with player progress */}
            <div className="p-4 flex flex-col gap-2 items-center">
              <div className="flex items-center gap-2 text-stone-500 text-sm">
                <span className="w-4 h-4">{Icons.users}</span>
                Session {code}
              </div>
              <PlayerProgressBar players={players} totalGames={games.length} />
            </div>

            {/* Card stack */}
            <div className="flex-1 flex items-center justify-center p-4">
              <div className="relative w-full max-w-sm h-full max-h-[32rem]">
                {currentIndex >= games.length ? (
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
                ) : (
                  games.slice(currentIndex, currentIndex + 2).map((game, i) => (
                    <SwipeCard
                      key={game.id}
                      game={game}
                      isTop={i === 0}
                      onSwipeLeft={handleSwipeLeft}
                      onSwipeRight={handleSwipeRight}
                    />
                  ))
                )}
              </div>
            </div>

            {/* Action buttons */}
            {currentIndex < games.length && (
              <div className="px-4 py-3 sm:p-6">
                <div className="flex items-center justify-center gap-6 sm:gap-8">
                  <button
                    onClick={handleSwipeLeft}
                    className="w-16 h-16 sm:w-20 sm:h-20 bg-red-500/20 hover:bg-red-500/40 rounded-full flex items-center justify-center text-red-400 transition-all hover:scale-110"
                  >
                    <span className="w-8 h-8 sm:w-10 sm:h-10">{Icons.x}</span>
                  </button>
                  <button
                    onClick={handleSwipeRight}
                    className="w-16 h-16 sm:w-20 sm:h-20 bg-emerald-500/20 hover:bg-emerald-500/40 rounded-full flex items-center justify-center text-emerald-400 transition-all hover:scale-110"
                  >
                    <span className="w-8 h-8 sm:w-10 sm:h-10">{Icons.heart}</span>
                  </button>
                </div>
                {/* Done early button */}
                <button
                  onClick={markPlayerDone}
                  className="mt-4 mx-auto block text-stone-500 hover:text-amber-400 text-sm transition-colors"
                >
                  Done picking? Finish now →
                </button>
              </div>
            )}

            {/* Progress bar */}
            <div className="px-6 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex-1 h-1.5 bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300"
                    style={{ width: `${((currentIndex + 1) / games.length) * 100}%` }}
                  />
                </div>
                <span className="text-stone-500 text-xs whitespace-nowrap">
                  {currentIndex + 1} / {games.length}
                </span>
              </div>
            </div>

            {/* End session button (host only) */}
            {isHost && (
              <div className="px-6 pb-4">
                <button
                  onClick={handleEndSession}
                  className="w-full bg-stone-800 hover:bg-stone-700 text-stone-400 py-3 rounded-xl font-medium transition-colors"
                >
                  End Session & Show Results
                </button>
              </div>
            )}
          </div>
        )}

        {/* WAITING PHASE */}
        {phase === "waiting" && (
          <div className="h-full flex flex-col items-center justify-center px-6">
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
          </div>
        )}

        {/* RESULTS PHASE */}
        {phase === "results" && results && (
          <SessionResults
            sessionCode={code}
            players={players}
            voterCount={results.session.totalVoters}
            unanimousMatches={results.unanimousMatches}
            rankedResults={results.rankedResults}
            onClose={handleClose}
          />
        )}
      </div>
    </div>
  );
}
