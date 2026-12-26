"use client";

import { createContext, useCallback, useContext } from "react";
import { withShareToken } from "@/lib/share";

const ShareTokenContext = createContext<string | null>(null);

export function ShareTokenProvider({
  token,
  children,
}: {
  token: string | null;
  children: React.ReactNode;
}) {
  return <ShareTokenContext.Provider value={token}>{children}</ShareTokenContext.Provider>;
}

export function useShareToken(): string | null {
  return useContext(ShareTokenContext);
}

/** Link to a game page, carrying the visitor's share token when there is one */
export function useGameHref(): (gameId: string) => string {
  const token = useContext(ShareTokenContext);
  return useCallback(
    (gameId: string) => withShareToken(`/game/${gameId}`, token),
    [token]
  );
}
