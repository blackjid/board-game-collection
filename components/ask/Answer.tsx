"use client";

import { Fragment, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CircleAlert, Dice6, ExternalLink, House } from "lucide-react";

import { PlayerTag } from "@/components/PlayerTag";
import { Rating } from "@/components/Rating";
import { toBlocks, type AnswerBlock, type AnswerPiece, type AnswerQuote } from "@/lib/answer-text";
import type { AnswerGame, AnswerGames } from "@/lib/chat-types";
import { playtimeRange } from "@/lib/game-data";
import { dayKey, formatKey } from "@/lib/play-day";
import { rulebookFile, type RulebookData } from "@/lib/rulebook-types";
import { cn } from "@/lib/utils";

/** Shows where a rule is. Its words open below the paragraph */
function PageChip({ rule, open, onToggle }: { rule: AnswerQuote; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`Page ${rule.page} of the rulebook`}
      className={cn(
        // Larger to the finger than to the eye
        "relative mx-0.5 rounded-md px-2 py-0.5 align-[1px] text-[13px] leading-5 font-medium whitespace-nowrap after:absolute after:-inset-x-1 after:-inset-y-2.5",
        open ? "bg-foreground text-background" : "bg-secondary hover:bg-foreground/20"
      )}
    >
      p. {rule.page}
    </button>
  );
}

function Quote({ rule, rulebooks }: { rule: AnswerQuote; rulebooks: RulebookData[] }) {
  const book = rulebooks.find(({ id }) => id === rule.bookId);
  return (
    <figure className="rounded-xl border bg-card px-3.5 py-3 text-[15px] leading-normal">
      <figcaption className="flex items-center justify-between gap-3 text-[13px] font-semibold">
        <span className="min-w-0 break-words">
          {book && rulebooks.length > 1 ? book.name : "Rulebook"}, page {rule.page}
        </span>
        {book && (
          <a
            href={`${rulebookFile(book.id)}#page=${rule.page}`}
            target="_blank"
            rel="noopener"
            className="-my-2.5 flex min-h-10 shrink-0 items-center gap-1.5 font-normal hover:underline"
          >
            Open
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </figcaption>
      <blockquote className="mt-1 text-muted-foreground">“{rule.quote}”</blockquote>
    </figure>
  );
}

function Pieces({ pieces, chip }: { pieces: AnswerPiece[]; chip?: (rule: AnswerQuote, i: number) => React.ReactNode }) {
  return pieces.map((piece, i) => {
    if (typeof piece === "string") return <Fragment key={i}>{piece}</Fragment>;
    if ("strong" in piece) return <strong key={i} className="font-semibold">{piece.strong}</strong>;
    if ("rule" in piece) return <Fragment key={i}>{chip?.(piece.rule, i)}</Fragment>;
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
}

/** A paragraph or list item, with the quote that was opened under it */
function Text({ pieces, rulebooks }: { pieces: AnswerPiece[]; rulebooks: RulebookData[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const opened = open === null ? undefined : pieces[open];
  return (
    <>
      <span className="whitespace-pre-line">
        <Pieces
          pieces={pieces}
          chip={(rule, i) => <PageChip rule={rule} open={open === i} onToggle={() => setOpen(open === i ? null : i)} />}
        />
      </span>
      {typeof opened === "object" && "rule" in opened && (
        <div className="mt-2">
          <Quote rule={opened.rule} rulebooks={rulebooks} />
        </div>
      )}
    </>
  );
}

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

interface AnswerProps {
  text: string;
  games: AnswerGames;
  rulebooks?: RulebookData[];
  /** Below an answer that needs a rulebook which is not there */
  noRulebook?: React.ReactNode;
}

function Block({ block, games, rulebooks = [], noRulebook }: { block: AnswerBlock } & Omit<AnswerProps, "text">) {
  switch (block.type) {
    case "games":
      return (
        <ul>
          {block.items.map((item, i) => (
            <GameRow key={i} {...item} game={games[item.id]} />
          ))}
        </ul>
      );
    case "list": {
      const items = block.items.map((pieces, i) => (
        <li key={i}>
          <Text pieces={pieces} rulebooks={rulebooks} />
        </li>
      ));
      return block.ordered ? (
        <ol start={block.start} className="list-decimal space-y-1 pl-6">
          {items}
        </ol>
      ) : (
        <ul className="list-disc space-y-1 pl-5">{items}</ul>
      );
    }
    case "house":
      return (
        <div className="rounded-xl bg-secondary px-3.5 py-3 text-[15px] leading-normal">
          <p className="flex items-center gap-2 text-[13px] font-semibold">
            <House className="size-3.5" aria-hidden />
            Your house rule
          </p>
          <p className="mt-1">{block.text}</p>
        </div>
      );
    case "unsure":
      return (
        <p className="flex items-center gap-2 text-sm text-warning">
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          Not confirmed in the rulebook
        </p>
      );
    case "norules":
      return noRulebook;
    default:
      return (
        <div>
          <Text pieces={block.pieces} rulebooks={rulebooks} />
        </div>
      );
  }
}

/** What an answer says. Only its games and pages lead anywhere: nothing else in it is trusted to */
export function Answer({ text, ...rest }: AnswerProps) {
  return (
    <div className="space-y-3 break-words">
      {toBlocks(text).map((block, i) => (
        <Block key={i} block={block} {...rest} />
      ))}
    </div>
  );
}
