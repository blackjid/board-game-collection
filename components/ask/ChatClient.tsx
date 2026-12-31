"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Info, Loader2, MoreVertical, SquarePen, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Answer } from "@/components/ask/Answer";
import { AskBar } from "@/components/ask/AskBar";
import { BeforeYouAsk } from "@/components/ask/BeforeYouAsk";
import { Examples } from "@/components/ask/Examples";
import { useLiveAnswer } from "@/components/ask/use-live-answer";
import { PageHeader } from "@/components/PageHeader";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch, isSessionExpired } from "@/lib/api-client";
import type { AnswerStatus, ChatMessageData, LookingAt, OpenChat } from "@/lib/chat-types";
import { useStableCallback, useSyncedState } from "@/lib/hooks";
import { WITHOUT_RULEBOOK } from "@/lib/game-questions";
import { pageWidth } from "@/lib/page-width";
import { savedPagesChanged } from "@/lib/saved-pages";
import { toastError } from "@/lib/toast-error";
import { markGone } from "@/lib/use-back";
import { useOnline } from "@/lib/use-online";
import { cn } from "@/lib/utils";

const LOOKING: Record<LookingAt, string> = {
  games: "Looking through the games...",
  lists: "Looking at the lists...",
  plays: "Looking through the plays...",
  statistics: "Looking at the statistics...",
  players: "Looking at who plays...",
};

/** How an answer ended, where it did not end well */
const ENDS: Partial<Record<AnswerStatus, { text: string; retry?: true }>> = {
  stopped: { text: "Stopped." },
  interrupted: { text: "The server stopped before the answer was finished.", retry: true },
  cut_off: { text: "The answer got too long and was cut off." },
  refused: { text: "OpenAI did not want to answer this." },
  busy: { text: "OpenAI is busy. Try again in a minute.", retry: true },
  limit: { text: "This month’s limit was reached before the answer was finished." },
  failed: { text: "The answer did not arrive. Try again.", retry: true },
};
const setupEnd = (isAdmin: boolean) => ({
  text: isAdmin
    ? "OpenAI did not accept the server’s key, or it has no credit left."
    : "Asking does not work right now. Tell an admin.",
  retry: true as const,
});

function End({ status, isAdmin, onRetry }: { status: AnswerStatus; isAdmin: boolean; onRetry?: () => void }) {
  const end = status === "setup" ? setupEnd(isAdmin) : ENDS[status];
  if (!end) return null;
  if (!end.retry) return <p className="text-[15px] text-muted-foreground">{end.text}</p>;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-[15px] text-destructive">
      <TriangleAlert className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{end.text}</span>
      {onRetry && (
        <Button variant="outline" size="sm" className="text-foreground max-md:h-10" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/** Under an answer that says the game has no rulebook */
function NoRulebook({ gameId, canEdit, hasOne }: { gameId: string; canEdit: boolean; hasOne: boolean }) {
  // Added since: the question can be asked again
  if (hasOne) return null;
  if (!canEdit) return <p className="text-muted-foreground">A collection manager can add one.</p>;
  return (
    <Link href={`/ask/rulebooks/${gameId}`} className={cn(buttonVariants({ variant: "secondary" }), "h-11 px-4 text-[15px]")}>
      Add rulebook
    </Link>
  );
}

/** Keeps what is being written in sight, until its question is at the top or the reader scrolls */
function useFollow(chatId: string, written: string) {
  const question = useRef<HTMLLIElement>(null);
  const following = useRef(false);
  const shownAt = useRef(0);

  const show = useStableCallback(() => {
    const header = document.querySelector("[data-slot=page-header]")?.getBoundingClientRect().height ?? 0;
    const top = (question.current?.getBoundingClientRect().top ?? 0) + window.scrollY - header - 8;
    const bottom = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.min(top, bottom) });
    shownAt.current = window.scrollY;
  });

  // A chat opens at its last question, unless the reader comes back to where they
  // were. Not a layout effect: Next scrolls a new page to its top in one
  useEffect(() => {
    if (window.scrollY === 0) show();
  }, [chatId, show]);
  useLayoutEffect(() => {
    if (following.current) show();
  }, [written, show]);
  useEffect(() => {
    const stop = () => {
      following.current = false;
    };
    // With the keys, the scrollbar or a screen reader
    const onScroll = () => {
      if (window.scrollY < shownAt.current - 2) stop();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
    };
  }, []);

  const follow = useStableCallback(() => {
    following.current = true;
  });
  return { question, follow };
}

export function ChatClient({
  chat: initialChat,
  isAdmin,
  canEdit = false,
}: {
  chat: OpenChat;
  isAdmin: boolean;
  /** May add a rulebook */
  canEdit?: boolean;
}) {
  const router = useRouter();
  const online = useOnline();
  const [chat, setChat] = useSyncedState(initialChat);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reading, setReading] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const [ended, setEnded] = useState(false);

  // One answer at a time, always the last
  const last = chat.messages.at(-1);
  const runningId = last?.status === "running" ? last.id : null;
  const { live, error: lost } = useLiveAnswer(chat.id, runningId, {
    onEnd: () => {
      setEnded(true);
      savedPagesChanged();
      router.refresh();
    },
    onChat: (saved) => {
      setChat(saved);
      setEnded(true);
      savedPagesChanged();
    },
  });

  // What was saved at its end is right, also when the end was missed here
  const messages = chat.messages.map((message) =>
    message.id === live?.id && message.status === "running" ? { ...message, text: live.text, status: live.status } : message
  );
  const games = { ...chat.games, ...live?.games };
  const answer = messages.at(-1);
  const running = answer?.status === "running";
  const lastQuestion = messages.findLastIndex(({ role }) => role === "user");
  const busyText = live?.looking && live.id === answer?.id ? LOOKING[live.looking] : "Thinking...";

  const { question, follow } = useFollow(chat.id, `${answer?.id} ${answer?.text} ${answer?.status}`);
  useEffect(() => {
    if (runningId) follow();
  }, [runningId, follow]);

  const send = async (body: { text: string } | { retry: string }) => {
    setSending(true);
    setError(null);
    setEnded(false);
    try {
      await apiFetch("/api/chats", { method: "POST", body: { ...body, chatId: chat.id } });
      follow();
      // Sooner than the refresh, which brings it too
      await apiFetch<{ chat: OpenChat }>(`/api/chats/${chat.id}`).then(
        ({ chat: asked }) => setChat(asked),
        () => {}
      );
      router.refresh(); // For who leaves meanwhile and comes back
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setSending(false);
    }
  };

  const stop = async () => {
    try {
      setChat((await apiFetch<{ chat: OpenChat }>(`/api/chats/${chat.id}/stop`, { method: "POST" })).chat);
    } catch (e) {
      toastError(e, "The answer was not stopped");
    }
  };

  const archive = async (archived: boolean) => {
    try {
      await apiFetch(`/api/chats/${chat.id}`, { method: "PATCH", body: { archived } });
      router.refresh();
      return true;
    } catch (e) {
      toastError(e, archived ? "The chat was not archived" : "The chat was not brought back");
      return false;
    }
  };
  const putAway = async () => {
    if (!(await archive(true))) return;
    toast("Chat archived", { action: { label: "Undo", onClick: () => void archive(false) } });
    router.push("/ask");
  };

  const remove = async () => {
    const sure = await confirm({
      title: "Delete this chat?",
      description: `“${chat.title}” and its answers are deleted. This cannot be undone.`,
      confirmLabel: "Delete chat",
      destructive: true,
    });
    if (!sure) return;
    try {
      await apiFetch(`/api/chats/${chat.id}`, { method: "DELETE" });
    } catch (e) {
      toastError(e, "The chat was not deleted");
      return;
    }
    const path = `/ask/${chat.id}`;
    markGone(path);
    savedPagesChanged(path);
    router.replace("/ask");
    router.refresh();
  };

  const messageRow = (message: ChatMessageData, i: number) =>
    message.role === "user" ? (
      <li
        key={message.id}
        ref={i === lastQuestion ? question : undefined}
        className="max-w-[84%] self-end rounded-[18px] rounded-br-[5px] bg-secondary px-3.5 py-2 break-words whitespace-pre-wrap"
      >
        <span className="sr-only">You: </span>
        {message.text}
      </li>
    ) : (
      <li key={message.id} className="space-y-3">
        {message.text && (
          <Answer
            text={message.text}
            games={games}
            rulebooks={chat.rulebooks}
            noRulebook={chat.game && <NoRulebook gameId={chat.game.id} canEdit={canEdit} hasOne={chat.rulebooks.length > 0} />}
          />
        )}
        {i === messages.length - 1 && message.status === "done" && /\[\[norules:/.test(message.text) && (
          <div className="pt-3">
            <p className="text-sm text-muted-foreground">I can still answer</p>
            <Examples questions={WITHOUT_RULEBOOK} onAsk={(text) => void send({ text })} disabled={sending} />
          </div>
        )}
        {message.status === "running" && (!message.text || live?.looking) && (
          <p className="flex items-center gap-3 text-muted-foreground">
            <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
            {busyText}
          </p>
        )}
        <End
          status={message.status}
          isAdmin={isAdmin}
          onRetry={i === messages.length - 1 && online && !sending ? () => void send({ retry: message.id }) : undefined}
        />
      </li>
    );

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-background">
      <PageHeader title={chat.game?.name ?? "Your games"} width="narrow" back={{ href: "/ask", label: "Ask" }}>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-10 md:size-9" />} aria-label="More">
            <MoreVertical className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => router.push(chat.game ? `/ask/game/${chat.game.id}` : "/ask")}>
              <SquarePen className="size-4" />
              New chat
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void (chat.archived ? archive(false) : putAway())} disabled={running}>
              {chat.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
              {chat.archived ? "Unarchive" : "Archive"}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setReading(true)}>
              <Info className="size-4" />
              Privacy
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => void remove()}>
              <Trash2 className="size-4" />
              Delete chat
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <main className={cn(pageWidth("narrow"), "flex-1 pt-2 pb-6")}>
        <ol aria-label="Chat" className="flex flex-col gap-[18px] text-base leading-relaxed">
          {messages.map(messageRow)}
        </ol>
        {running && !!lost && (
          <p className="mt-3 text-sm text-muted-foreground">
            {isSessionExpired(lost)
              ? "You are signed out. Sign in again to see the rest."
              : "No connection to the server. The answer goes on there."}
          </p>
        )}
        {/* Word by word would be read over and over */}
        <p role="status" className="sr-only">
          {running ? busyText : ended ? "The answer is here." : ""}
        </p>
      </main>

      <AskBar
        error={error}
        onAsk={(text) => send({ text })}
        onStop={running ? () => void stop() : undefined}
        sending={sending}
        aboutGame={!!chat.game}
      />

      <BeforeYouAsk open={reading} onOpenChange={setReading} />
      {confirmDialog}
    </div>
  );
}
