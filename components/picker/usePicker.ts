"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiFetch, type ApiError } from "@/lib/api-client";
import {
  NO_FILTERS,
  filterGames,
  randomItem,
  shuffle,
  type Filters,
  type PickGame,
} from "@/lib/picker";
import { toastError } from "@/lib/toast-error";

export type WizardStep =
  | "welcome"
  | "players"
  | "kids"
  | "time"
  | "mood"
  | "expansions"
  | "swipe"
  | "picked";

const STEPS: WizardStep[] = [
  "welcome",
  "players",
  "kids",
  "time",
  "mood",
  "expansions",
  "swipe",
  "picked",
];

/**
 * State of the wizard and the swipe deck.
 *
 * @param url returns `{ games, collectionName }`
 * @param shareToken of the list the games come from
 */
export function usePicker(url: string, shareToken?: string | null) {
  const router = useRouter();
  const [allGames, setAllGames] = useState<PickGame[]>([]);
  // Null until the player touches the switch
  const [othersChoice, setIncludeOthers] = useState<boolean | null>(null);
  const [collectionName, setCollectionName] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [notFound, setNotFound] = useState(false);

  const [step, setStep] = useState<WizardStep>("welcome");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [swipeGames, setSwipeGames] = useState<PickGame[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [maybePile, setMaybePile] = useState<PickGame[]>([]);
  const [pickedGame, setPickedGame] = useState<PickGame | null>(null);
  const [pickedViaLucky, setPickedViaLucky] = useState(false);

  const [isCollaborative, setIsCollaborative] = useState(false);
  const [showNameInput, setShowNameInput] = useState(false);
  const [hostName, setHostName] = useState("");
  const [creatingSession, setCreatingSession] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ games?: PickGame[]; collectionName?: string }>(url);
      setAllGames(data.games || []);
      setCollectionName(data.collectionName);
      setLoadError(null);
    } catch (error) {
      // Private and missing lists answer 404 alike
      if ((error as ApiError).status === 404) setNotFound(true);
      else setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    void (async () => load())();
  }, [load]);

  const retry = () => {
    setLoading(true);
    load();
  };

  // With nothing owned, the default would leave a dead start screen
  const includeOthers = othersChoice ?? allGames.every((g) => g.owned === false);
  const games = useMemo(
    () => (includeOthers ? allGames : allGames.filter((g) => g.owned !== false)),
    [allGames, includeOthers]
  );
  const otherCount = allGames.filter((g) => g.owned === false).length;

  const toggleOthers = (include: boolean) => {
    setIncludeOthers(include);
    // A mood only the other games had would silently match nothing
    setFilters((f) => ({ ...f, categories: [] }));
  };

  const availableCategories = useMemo(() => {
    const counts: Record<string, number> = {};
    games.forEach((g) => g.categories.forEach((c) => (counts[c] = (counts[c] || 0) + 1)));
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([category]) => category);
  }, [games]);

  // Entering the deck from the wizard deals a new one
  const deal = (dealFilters: Filters) => {
    setCurrentIndex(0);
    setMaybePile([]);
    setPickedGame(null);
    setPickedViaLucky(false);
    setSwipeGames(shuffle(filterGames(games, dealFilters)));
    setStep("swipe");
  };

  const goBack = () => {
    // The deck and the maybe pile stay as they were left
    if (step === "picked") return setStep(pickedViaLucky ? "welcome" : "swipe");
    let previous = STEPS[Math.max(0, STEPS.indexOf(step) - 1)];
    // Solo players are not asked about kids
    if (previous === "kids" && filters.players === 1) previous = "players";
    setStep(previous);
  };

  const startSolo = () => {
    setIsCollaborative(false);
    setStep("players");
  };

  const startTogether = () => {
    setIsCollaborative(true);
    setShowNameInput(true);
  };

  const cancelTogether = () => {
    setIsCollaborative(false);
    setShowNameInput(false);
  };

  const continueTogether = () => {
    if (hostName.trim()) setStep("players");
  };

  const choosePlayers = (players: number | null) => {
    setFilters((f) => ({ ...f, players }));
    setStep(players === 1 ? "time" : "kids");
  };

  const chooseKids = (kidsPlaying: boolean | null) => {
    setFilters((f) => ({ ...f, kidsPlaying }));
    setStep("time");
  };

  const chooseTime = (time: Filters["time"]) => {
    setFilters((f) => ({ ...f, time }));
    setStep("mood");
  };

  const toggleCategory = (category: string) => {
    setFilters((f) => ({
      ...f,
      categories: f.categories.includes(category)
        ? f.categories.filter((c) => c !== category)
        : [...f.categories, category],
    }));
  };

  const chooseExpansions = async (includeExpansions: boolean) => {
    const chosen = { ...filters, includeExpansions };
    setFilters(chosen);
    if (!isCollaborative) return deal(chosen);

    const gameIds = filterGames(games, chosen).map((g) => g.id);
    if (gameIds.length === 0) return void toast.error("No games match these filters");

    setCreatingSession(true);
    try {
      const data = await apiFetch<{ session: { code: string }; playerId: string }>(
        "/api/pick/sessions",
        {
          method: "POST",
          body: {
            hostName,
            type: "collaborative",
            filters: chosen,
            gameIds,
            shareToken: shareToken ?? undefined,
          },
        }
      );
      sessionStorage.setItem(
        `player_${data.session.code}`,
        JSON.stringify({ playerId: data.playerId, playerName: hostName, isHost: true })
      );
      router.push(`/pick/session/${data.session.code}`);
    } catch (error) {
      toastError(error, "Failed to create the session");
      setCreatingSession(false);
    }
  };

  // Record a solo pick in the history; never gets in the player's way
  const recordPick = (winner: PickGame, deck: PickGame[]) => {
    apiFetch("/api/pick/sessions", {
      method: "POST",
      body: {
        hostName: "Solo Player",
        type: "solo",
        filters,
        gameIds: deck.map((g) => g.id),
        winnerGameId: winner.id,
        shareToken: shareToken ?? undefined,
      },
    }).catch((error) => console.error("Failed to persist solo session:", error));
  };

  const pick = (game: PickGame, deck: PickGame[]) => {
    setPickedGame(game);
    setStep("picked");
    recordPick(game, deck);
  };

  const feelingLucky = () => {
    setPickedViaLucky(true);
    pick(randomItem(games), games);
  };

  const swipeLeft = () => setCurrentIndex((i) => i + 1);

  const swipeRight = () => {
    const game = swipeGames[currentIndex];
    if (game) setMaybePile((pile) => [...pile, game]);
    setCurrentIndex((i) => i + 1);
  };

  const swipeUp = () => {
    const game = swipeGames[currentIndex];
    if (!game) return;
    setPickedViaLucky(false);
    pick(game, swipeGames);
  };

  const pickFromMaybe = () => {
    setPickedViaLucky(false);
    pick(randomItem(maybePile), swipeGames);
  };

  return {
    games,
    otherCount,
    includeOthers,
    toggleOthers,
    collectionName,
    loading,
    loadError,
    retry,
    notFound,
    creatingSession,
    step,
    filters,
    availableCategories,
    swipeGames,
    currentIndex,
    maybePile,
    pickedGame,
    showNameInput,
    hostName,
    setHostName,
    goBack,
    restart: () => setStep("welcome"),
    startSolo,
    startTogether,
    cancelTogether,
    continueTogether,
    choosePlayers,
    chooseKids,
    chooseTime,
    toggleCategory,
    confirmMood: () => setStep("expansions"),
    chooseExpansions,
    feelingLucky,
    swipeLeft,
    swipeRight,
    swipeUp,
    pickFromMaybe,
  };
}

export type PickerState = ReturnType<typeof usePicker>;
