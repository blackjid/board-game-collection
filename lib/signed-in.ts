"use client";

import { createContext, useContext } from "react";

/** The signed-in user's id, or null for a visitor */
export const ViewerContext = createContext<string | null>(null);

export const useViewerId = () => useContext(ViewerContext);

/** Whether the viewer has "Ask" (lib/ai-settings.ts) */
export const AskContext = createContext(false);

export const useHasAsk = () => useContext(AskContext);

/** Whether to offer what only signed-in users can do; the API still checks */
export const useSignedIn = () => useViewerId() !== null;
