"use client";

import Image from "next/image";
import Link from "next/link";
import { BookOpen, Dice6, ExternalLink } from "lucide-react";

import { AskBar } from "@/components/ask/AskBar";
import { ChatList } from "@/components/ask/ChatList";
import { Examples } from "@/components/ask/Examples";
import { useNewChat } from "@/components/ask/use-new-chat";
import { PageHeader } from "@/components/PageHeader";
import type { ChatGame, ChatSummary } from "@/lib/chat-types";
import { WITH_RULEBOOK, WITHOUT_RULEBOOK } from "@/lib/game-questions";
import { pageWidth } from "@/lib/page-width";
import { rulebookFile, rulebookText, type RulebookData } from "@/lib/rulebook-types";
import { cn } from "@/lib/utils";

interface AskGameClientProps {
  game: ChatGame;
  rulebooks: RulebookData[];
  hasHouseRules: boolean;
  /** Earlier ones about this game */
  chats: ChatSummary[];
  isNew: boolean;
  /** May add a rulebook */
  canEdit: boolean;
}

/** Where a chat about one game begins */
export function AskGameClient({ game, rulebooks, hasHouseRules, chats, isNew, canEdit }: AskGameClientProps) {
  const { ask, sending, error, dialog } = useNewChat({ gameId: game.id, isNew });
  return (
    <div className="flex min-h-screen min-w-0 flex-1 flex-col bg-background">
      <PageHeader title={game.name} width="narrow" back={{ href: `/game/${game.id}`, label: "Game" }} />

      <main className={cn(pageWidth("narrow"), "flex-1 pt-2 pb-6")}>
        <div className="mb-5 flex items-center gap-4">
          <span className="flex size-16 shrink-0 items-center justify-center">
            {game.image ? (
              <Image
                src={game.image}
                alt=""
                width={128}
                height={128}
                sizes="64px"
                className="h-auto max-h-16 w-auto max-w-16 rounded-[3px] object-contain"
              />
            ) : (
              <Dice6 className="size-7 text-muted-foreground" aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            {rulebooks.map((book) => (
              <a
                key={book.id}
                href={rulebookFile(book.id)}
                target="_blank"
                rel="noopener"
                className="group flex min-h-10 items-center gap-2.5"
              >
                <BookOpen className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-[15px] font-medium group-hover:underline">
                    <span className="truncate">{rulebooks.length > 1 ? book.name : "Rulebook"}</span>
                    <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  </span>
                  <span className="block text-[13px] text-muted-foreground">{rulebookText(book)}</span>
                </span>
              </a>
            ))}
            {!rulebooks.length && <p className="text-[15px]">No rulebook yet</p>}
            {!rulebooks.length && (
              <p className="text-[13px] text-muted-foreground">
                {canEdit ? (
                  <Link href={`/ask/rulebooks/${game.id}`} className="inline-flex min-h-10 items-center underline underline-offset-4">
                    Add rulebook
                  </Link>
                ) : (
                  "Rules questions need one. A collection manager can add it."
                )}
              </p>
            )}
            {hasHouseRules && <p className="text-[13px] text-muted-foreground">With your house rules</p>}
          </div>
        </div>

        <Examples
          questions={rulebooks.length ? WITH_RULEBOOK : WITHOUT_RULEBOOK}
          onAsk={(text) => void ask(text)}
          disabled={sending}
        />

        {chats.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-1 text-[15px] font-semibold">Earlier</h2>
            <ChatList chats={chats} />
          </section>
        )}
      </main>

      <AskBar error={error} onAsk={ask} sending={sending} aboutGame />
      {dialog}
    </div>
  );
}
