"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BIG_BUTTON, SOLID, ScrollScreen } from "@/components/picker/ScrollScreen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBack } from "@/lib/use-back";
import { apiFetch, errorMessage, type ApiError } from "@/lib/api-client";

function JoinPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialCode = searchParams.get("code") || "";

  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionInfo, setSessionInfo] = useState<{
    hostName: string;
    totalGames: number;
    playerCount: number;
  } | null>(null);

  // Validate session code when provided
  useEffect(() => {
    const validateSession = async () => {
      if (code.length !== 6) {
        setSessionInfo(null);
        return;
      }

      try {
        const data = await apiFetch<{
          session: { status: string; hostName: string };
          games: unknown[];
          players: unknown[];
        }>(`/api/pick/sessions/${code}`);
        if (data.session.status !== "active") {
          setError("This session has ended");
          setSessionInfo(null);
        } else {
          setSessionInfo({
            hostName: data.session.hostName,
            totalGames: data.games.length,
            playerCount: data.players.length,
          });
          setError("");
        }
      } catch (error) {
        setError(
          (error as ApiError).status === 404
            ? "Session not found"
            : errorMessage(error, "Failed to validate session")
        );
        setSessionInfo(null);
      }
    };

    validateSession();
  }, [code]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!code || code.length !== 6) {
      setError("Please enter a valid 6-character session code");
      return;
    }

    if (!name.trim()) {
      setError("Please enter your name");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const data = await apiFetch<{ player: { id: string; name: string; isHost: boolean } }>(
        `/api/pick/sessions/${code}/join`,
        { method: "POST", body: { playerName: name.trim() } }
      );

      // Store player info in session storage
      sessionStorage.setItem(`player_${code}`, JSON.stringify({
        playerId: data.player.id,
        playerName: data.player.name,
        isHost: data.player.isHost,
      }));

      // Navigate to session page
      router.replace(`/pick/session/${code}`);
    } catch (error) {
      setError(errorMessage(error, "Failed to join session"));
      setLoading(false);
    }
  };

  const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    setCode(value);
    setError("");
  };

  const back = useBack({ href: "/pick", label: "Back" }, /^\/pick\/session/);
  const field = "h-14 rounded-xl";

  return (
    <div className="fixed inset-0 bg-background text-foreground" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <Button
        variant="outline"
        render={<Link href={back.href} onClick={back.onClick} />}
        className={`absolute left-4 z-50 h-11 ${SOLID}`}
        style={{ top: "calc(1rem + env(safe-area-inset-top))" }}
      >
        <ArrowLeft /> Back
      </Button>

      <ScrollScreen>
        <div className="max-w-sm w-full">
          <div className="text-center mb-8 short:mb-5">
            <h1 className="text-3xl font-semibold tracking-tight mb-2">Join Game Session</h1>
            <p className="text-muted-foreground">
              Enter the session code to start picking games together
            </p>
          </div>

          <form onSubmit={handleJoin} className="space-y-5">
            <div>
              <label htmlFor="session-code" className="block text-sm font-medium mb-2">
                Session Code
              </label>
              <Input
                id="session-code"
                type="text"
                autoComplete="off"
                value={code}
                onChange={handleCodeChange}
                placeholder="ABC123"
                className={`${field} text-center text-3xl md:text-3xl font-semibold tracking-[0.3em]`}
                maxLength={6}
                autoFocus={!initialCode}
              />
            </div>

            {sessionInfo && (
              <div className="bg-card border rounded-xl p-4 text-center">
                <p className="text-success font-medium mb-1">
                  {sessionInfo.hostName}&apos;s Session
                </p>
                <p className="text-muted-foreground text-sm">
                  {sessionInfo.totalGames} games · {sessionInfo.playerCount} player{sessionInfo.playerCount !== 1 ? "s" : ""} joined
                </p>
              </div>
            )}

            <div>
              <label htmlFor="player-name" className="block text-sm font-medium mb-2">
                Your Name
              </label>
              <Input
                id="player-name"
                type="text"
                autoComplete="nickname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your name"
                className={`${field} px-4 text-lg md:text-lg`}
                maxLength={30}
              />
            </div>

            {error && (
              <div role="alert" className="border border-destructive rounded-xl p-4 text-center">
                <p className="text-destructive">{error}</p>
              </div>
            )}

            <Button
              type="submit"
              disabled={loading || !sessionInfo || !name.trim()}
              className={`${BIG_BUTTON} w-full`}
            >
              {loading ? (
                <>
                  <span className="size-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  Joining...
                </>
              ) : (
                "Join Session"
              )}
            </Button>
          </form>
        </div>
      </ScrollScreen>
    </div>
  );
}

export default function JoinPage() {
  return (
    <Suspense fallback={
      <div className="fixed inset-0 bg-background flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <JoinPageContent />
    </Suspense>
  );
}
