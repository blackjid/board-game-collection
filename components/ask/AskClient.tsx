"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, BookOpen, ChevronRight, Info, MoreVertical } from "lucide-react";

import { AskError } from "@/components/ask/AskError";
import { AskField } from "@/components/ask/AskField";
import { BeforeYouAsk } from "@/components/ask/BeforeYouAsk";
import { ChatList } from "@/components/ask/ChatList";
import { Examples } from "@/components/ask/Examples";
import { useNewChat } from "@/components/ask/use-new-chat";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ChatSummary } from "@/lib/chat-types";
import { pageWidth } from "@/lib/page-width";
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
  const { ask, sending, error, dialog } = useNewChat({ isNew });
  const [reading, setReading] = useState(false);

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

        <div className="mt-3">
          <Examples questions={examples} onAsk={(text) => void ask(text)} disabled={sending} />
        </div>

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
      {dialog}
    </div>
  );
}
