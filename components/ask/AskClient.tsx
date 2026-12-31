"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, BookOpen, ChevronRight, Info, MoreVertical } from "lucide-react";

import { AskError } from "@/components/ask/AskError";
import { AskField } from "@/components/ask/AskField";
import { BeforeYouAsk } from "@/components/ask/BeforeYouAsk";
import { ChatList } from "@/components/ask/ChatList";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiFetch } from "@/lib/api-client";
import type { ChatSummary } from "@/lib/chat-types";
import { pageWidth } from "@/lib/page-width";
import { useOnline } from "@/lib/use-online";
import { cn } from "@/lib/utils";

interface AskClientProps {
  chats: ChatSummary[];
  examples: string[];
  /** Never asked before: first hears where questions go */
  isNew: boolean;
  /** May change the rulebooks */
  canEdit?: boolean;
}

export function AskClient({ chats, examples, isNew, canEdit }: AskClientProps) {
  const router = useRouter();
  const online = useOnline();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** Waits for the reader to have read "Before you ask" */
  const [waiting, setWaiting] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const send = async (text: string) => {
    setSending(true);
    setError(null);
    try {
      const { chatId } = await apiFetch<{ chatId: string }>("/api/chats", { method: "POST", body: { text } });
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

  return (
    <div className="min-h-screen min-w-0 flex-1 bg-background">
      <PageHeader title="Ask" width="narrow">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-10 md:size-9" />} aria-label="More">
            <MoreVertical className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canEdit && (
              <DropdownMenuLinkItem render={<Link href="/ask/rulebooks" />}>
                <BookOpen className="size-4" />
                Rulebooks
              </DropdownMenuLinkItem>
            )}
            <DropdownMenuItem onClick={() => setReading(true)}>
              <Info className="size-4" />
              Privacy
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <main className={cn(pageWidth("narrow"), "pt-2 pb-14")}>
        <AskField onAsk={ask} sending={sending} />
        <AskError error={error} className="mt-4" />

        <ul aria-label="Examples" className="mt-3 divide-y">
          {examples.map((example) => (
            <li key={example}>
              <button
                type="button"
                disabled={sending || !online}
                onClick={() => void ask(example)}
                className="flex min-h-[52px] w-full items-center rounded-md text-left text-base hover:text-muted-foreground disabled:text-muted-foreground md:text-[15px]"
              >
                {example}
              </button>
            </li>
          ))}
        </ul>

        {chats.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-1 text-[15px] font-semibold">Earlier</h2>
            <ChatList chats={chats} />
          </section>
        )}
        {!isNew && (
          <Link
            href="/ask/archived"
            className={cn(
              "flex min-h-14 items-center gap-3.5 text-[15px] text-muted-foreground hover:text-foreground",
              chats.length > 0 ? "border-t" : "mt-8"
            )}
          >
            <span className="flex size-10 shrink-0 items-center justify-center">
              <Archive className="size-[18px]" aria-hidden />
            </span>
            <span className="flex-1">Archived</span>
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </main>

      <BeforeYouAsk open={reading} onOpenChange={setReading} />
      <BeforeYouAsk
        open={waiting !== null}
        onOpenChange={(open) => !open && setWaiting(null)}
        onContinue={() => {
          const text = waiting;
          setWaiting(null);
          if (text) void send(text);
        }}
      />
    </div>
  );
}
