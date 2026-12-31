"use client";

import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { Dice6 } from "lucide-react";

import { PlayerTag } from "@/components/PlayerTag";
import { Rating } from "@/components/Rating";
import { toBlocks, type AnswerBlock, type AnswerPiece } from "@/lib/answer-text";
import type { AnswerGame, AnswerGames } from "@/lib/chat-types";
import { playtimeRange } from "@/lib/game-data";
import { dayKey, formatKey } from "@/lib/play-day";

const Pieces = ({ pieces }: { pieces: AnswerPiece[] }) =>
  pieces.map((piece, i) => {
    if (typeof piece === "string") return <Fragment key={i}>{piece}</Fragment>;
    if ("strong" in piece) return <strong key={i} className="font-semibold">{piece.strong}</strong>;
    return (
      <Link
        key={i}
        href={`/game/${piece.id}`}
        className="font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground"
      >
        {piece.name}
      </Link>
    );
  });

function lastPlayedText(lastPlayed: string | null) {
  if (!lastPlayed) return "Never played";
  const day = dayKey(lastPlayed);
  const thisYear = day.slice(0, 4) === dayKey(new Date()).slice(0, 4);
  return `Last played ${formatKey(day, { month: "short", ...(!thisYear && { year: "numeric" }) })}`;
}

function GameRow({ id, name, why, game }: { id: string; name: string; why: AnswerPiece[]; game?: AnswerGame }) {
  const time = game && playtimeRange(game);
  return (
    <li className="border-b py-2.5 last:border-b-0">
      <div className="relative flex min-h-14 items-center gap-3.5">
        <span className="flex size-14 shrink-0 items-center justify-center">
          {game?.image ? (
            <Image
              src={game.image}
              alt=""
              width={112}
              height={112}
              sizes="56px"
              className="h-auto max-h-14 w-auto max-w-14 rounded-[3px] object-contain"
            />
          ) : (
            <Dice6 className="size-6 text-muted-foreground" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            {/* All of the row opens the game */}
            <Link href={`/game/${id}`} className="min-w-0 truncate text-[15px] font-semibold after:absolute after:inset-0" title={name}>
              {name}
            </Link>
            {game && <Rating value={game.rating} className="text-[15px]" />}
          </div>
          {game && (
            <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
              <PlayerTag game={game} />
              <span className="min-w-0 flex-1 truncate">{lastPlayedText(game.lastPlayed)}</span>
              {time && <span className="shrink-0">{time} min</span>}
            </div>
          )}
          {why.length > 0 && (
            // Above the row's link, for those within it
            <p className="mt-1.5 text-sm break-words text-muted-foreground [&_a]:relative [&_a]:z-1">
              <Pieces pieces={why} />
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

function Block({ block, games }: { block: AnswerBlock; games: AnswerGames }) {
  if (block.type === "games") {
    return (
      <ul>
        {block.items.map((item, i) => (
          <GameRow key={i} {...item} game={games[item.id]} />
        ))}
      </ul>
    );
  }
  if (block.type === "list") {
    const List = block.ordered ? "ol" : "ul";
    return (
      <List className={block.ordered ? "list-decimal space-y-1 pl-6" : "list-disc space-y-1 pl-5"}>
        {block.items.map((pieces, i) => (
          <li key={i}>
            <Pieces pieces={pieces} />
          </li>
        ))}
      </List>
    );
  }
  return (
    <p className="whitespace-pre-line">
      <Pieces pieces={block.pieces} />
    </p>
  );
}

/** What an answer says. Only its games are links: nothing else in it is trusted to be one */
export function Answer({ text, games }: { text: string; games: AnswerGames }) {
  return (
    <div className="space-y-3 break-words">
      {toBlocks(text).map((block, i) => (
        <Block key={i} block={block} games={games} />
      ))}
    </div>
  );
}
