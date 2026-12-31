"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { BeforeYouAsk } from "@/components/ask/BeforeYouAsk";
import { apiFetch } from "@/lib/api-client";

/**
 * Begins a chat, about one game or all. Who never asked before (`isNew`) first
 * reads where questions go. Render `dialog` once.
 */
export function useNewChat({ gameId, isNew }: { gameId?: string; isNew: boolean }) {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** Waits for the reader to have read "Before you ask" */
  const [waiting, setWaiting] = useState<string | null>(null);

  const send = async (text: string) => {
    setSending(true);
    setError(null);
    try {
      const { chatId } = await apiFetch<{ chatId: string }>("/api/chats", { method: "POST", body: { text, gameId } });
      router.push(`/ask/${chatId}`);
      router.refresh(); // The list, for the way back
      // Still sending: this page is about to go
      return true;
    } catch (e) {
      setError(e);
      setSending(false);
      return false;
    }
  };

  const ask = async (text: string) => {
    if (sending) return false;
    if (!isNew) return send(text);
    setWaiting(text);
    return false;
  };

  const dialog = (
    <BeforeYouAsk
      open={waiting !== null}
      onOpenChange={(open) => !open && setWaiting(null)}
      onContinue={() => {
        const text = waiting;
        setWaiting(null);
        if (text) void send(text);
      }}
    />
  );
  return { ask, sending, error, dialog };
}
