"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { format, isThisYear, isToday, isYesterday } from "date-fns";
import { Library } from "lucide-react";

import { GameCover } from "@/components/rulebooks/GameCover";
import type { ChatSummary } from "@/lib/chat-types";

function whenText(iso: string) {
  const date = new Date(iso);
  if (isToday(date)) return "today";
  if (isYesterday(date)) return "yesterday";
  return format(date, isThisYear(date) ? "MMM d" : "MMM d, yyyy");
}

const never = () => () => {};

/** The reader's day, which the server does not know */
function When({ iso }: { iso: string }) {
  const text = useSyncExternalStore(never, () => whenText(iso), () => null);
  return text && <time dateTime={iso}>, {text}</time>;
}

export function ChatList({ chats }: { chats: ChatSummary[] }) {
  return (
    <ul>
      {chats.map((chat) => (
        <li key={chat.id}>
          <Link href={`/ask/${chat.id}`} className="-mx-3 flex min-h-16 items-center gap-3.5 rounded-[10px] px-3 py-2 hover:bg-card">
            {chat.game ? (
              <GameCover image={chat.game.image} />
            ) : (
              <span className="flex size-11 shrink-0 items-center justify-center text-muted-foreground">
                <Library className="size-[18px]" aria-hidden />
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-medium">{chat.title}</span>
              <span className="block truncate text-[13px] text-muted-foreground">
                {chat.game?.name ?? "All games"}
                <When iso={chat.activeAt} />
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
