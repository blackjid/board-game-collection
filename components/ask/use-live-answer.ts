"use client";

import { useEffect, useState } from "react";

import { apiFetch, ApiError } from "@/lib/api-client";
import type { AnswerEvent, AnswerGames, AnswerStatus, LookingAt, OpenChat } from "@/lib/chat-types";
import { useStableCallback } from "@/lib/hooks";

export interface LiveAnswer {
  id: string;
  text: string;
  status: AnswerStatus;
  looking: LookingAt | null;
  games: AnswerGames;
}

const TRY_AGAIN_MS = 3000;

/**
 * Follows the answer being written, `answerId`, through every loss of connection:
 * the server writes it whether anyone looks or not. The last one stays after its
 * end. `onChat` gets the chat as saved when the end was missed.
 */
export function useLiveAnswer(
  chatId: string,
  answerId: string | null,
  { onEnd, onChat }: { onEnd: () => void; onChat: (chat: OpenChat) => void }
) {
  const [live, setLive] = useState<LiveAnswer | null>(null);
  const [error, setError] = useState<unknown>(null);
  const ended = useStableCallback(onEnd);
  const read = useStableCallback(onChat);

  useEffect(() => {
    if (!answerId) return;
    let over = false;
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const leave = () => {
      over = true;
      clearTimeout(timer);
      source?.close();
    };
    const change = (next: (live: LiveAnswer) => LiveAnswer) =>
      setLive((old) =>
        next(old?.id === answerId ? old : { id: answerId, text: "", status: "running", looking: null, games: {} })
      );

    const receive = (event: AnswerEvent) => {
      setError(null);
      if (event.type === "answer") {
        // Another one already: this one ended out of sight
        if (event.message.id !== answerId) return void check();
        change((old) => ({ ...old, text: event.message.text, looking: null }));
      } else if (event.type === "games") change((old) => ({ ...old, games: { ...old.games, ...event.games } }));
      else if (event.type === "looking") change((old) => ({ ...old, looking: event.at }));
      else if (event.type === "text") change((old) => ({ ...old, text: old.text + event.text, looking: null }));
      else {
        change((old) => ({ ...old, status: event.status, looking: null }));
        leave();
        ended();
      }
    };

    // Nothing to follow: it has ended, or the server cannot be reached
    const check = async () => {
      source?.close();
      clearTimeout(timer);
      try {
        const { chat } = await apiFetch<{ chat: OpenChat }>(`/api/chats/${chatId}`);
        if (over) return;
        setError(null);
        const answer = chat.messages.find(({ id }) => id === answerId);
        if (answer?.status !== "running") {
          leave();
          read(chat);
          return;
        }
      } catch (e) {
        if (over) return;
        setError(e);
        // Signed out, or the chat is gone: trying again changes nothing
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
          leave();
          // Deleted on another device: the page says so
          if (e.status === 404) ended();
          return;
        }
      }
      timer = setTimeout(follow, TRY_AGAIN_MS);
    };

    const follow = () => {
      clearTimeout(timer);
      source?.close();
      const current = new EventSource(`/api/chats/${chatId}/stream`);
      source = current;
      current.onmessage = ({ data }) => receive(JSON.parse(data) as AnswerEvent);
      // The browser tries again by itself, but not after a 204 or an error page
      current.onerror = () => {
        if (current === source && !over) void check();
      };
    };
    // A phone cuts the connection of a page it puts away, and may not say so
    const onVisible = () => {
      if (document.visibilityState === "visible") follow();
    };

    follow();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      leave();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [chatId, answerId, ended, read]);

  return { live, error };
}
