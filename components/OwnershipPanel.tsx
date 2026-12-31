"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GameKebab } from "@/components/GameMenuItems";
import { useScrapeQueue } from "@/components/home/scrape-queue";
import { useGameActions, type GameCopy } from "@/components/useGameActions";
import { apiFetch } from "@/lib/api-client";
import { formatDay } from "@/lib/format-day";
import type { GameListData } from "@/lib/game-data";
import type { LoanData } from "@/lib/loans";
import { rulebookFile, rulebookText, type GameRulebooks } from "@/lib/rulebook-types";
import { toastError } from "@/lib/toast-error";
import type { Ownership } from "@/lib/ownership";

interface GameRef {
  id: string;
  name: string;
}

/** Sends a change at once, for actions without a form */
function useChange() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const change = async (path: string, body: object) => {
    setSaving(true);
    try {
      await apiFetch(path, { method: "PATCH", body });
      router.refresh();
    } catch (error) {
      toastError(error, "Failed to save");
    } finally {
      setSaving(false);
    }
  };
  return { saving, change };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 py-1.5">
      <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** One day for a game that came back the same day */
const loanDays = (lent: string, returned: string) => (lent === returned ? lent : `${lent} – ${returned}`);

/**
 * "Your copy" on the game page: the game's record in the collection. Signed-in
 * viewers only; OwnershipMenu changes it
 */
export function OwnershipPanel({
  game,
  ownership,
  lists = [],
  loans = [],
  canEdit,
  rules,
}: {
  game: GameRef;
  /** Null when the game was never in the collection */
  ownership: Ownership | null;
  lists?: { name: string; slug: string; contributor?: string }[];
  /** The open one first */
  loans?: LoanData[];
  canEdit: boolean;
  /** For those with "Ask" */
  rules?: Pick<GameRulebooks, "rulebooks" | "houseRules"> | null;
}) {
  const { saving, change } = useChange();
  const { previouslyOwned, acquisitionDate, notes, contributor } = ownership ?? {};
  const lent = loans.find((loan) => !loan.returnedAt);
  const past = loans.filter((loan) => loan.returnedAt);
  const nothingRecorded = !!ownership && !loans.length && !acquisitionDate && !notes && !contributor;

  const books = rules?.rulebooks ?? [];

  return (
    <section className="text-[15px]">
      <h2 className="mb-3 text-lg font-semibold tracking-tight">Your copy</h2>
      {!ownership && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground">Not in your collection</p>
          {canEdit && (
            <Button
              size="sm"
              variant="outline"
              className="max-md:h-10"
              disabled={saving}
              onClick={() => void change(`/api/games/${game.id}`, { isActive: true })}
            >
              <Plus className="size-4" />
              Add to collection
            </Button>
          )}
        </div>
      )}
      {previouslyOwned && <Badge variant="secondary" className="mb-1">Previously owned</Badge>}
      {(acquisitionDate || contributor || lists.length > 0 || loans.length > 0 || books.length > 0) && (
        <dl>
          {lists.length > 0 && (
            <Row label="In lists">
              <ul className="flex flex-wrap gap-x-3 gap-y-1">
                {lists.map((list) => (
                  <li key={list.slug}>
                    <Link href={`/lists/${list.slug}`} className="underline underline-offset-4">
                      {list.name}
                    </Link>
                    {list.contributor && `, from ${list.contributor}`}
                  </li>
                ))}
              </ul>
            </Row>
          )}
          {lent && (
            <Row label="Lent to">
              {lent.to}, since {formatDay(new Date(lent.lentAt))}
              {lent.note && <span className="block text-muted-foreground">{lent.note}</span>}
            </Row>
          )}
          {past.length > 0 && (
            <Row label="Lent before">
              <ul>
                {past.map((loan, i) => (
                  <li key={i}>
                    {loan.to}, {loanDays(formatDay(new Date(loan.lentAt)), formatDay(new Date(loan.returnedAt!)))}
                  </li>
                ))}
              </ul>
            </Row>
          )}
          {acquisitionDate && <Row label="Acquired">{formatDay(new Date(acquisitionDate))}</Row>}
          {contributor && <Row label="Contributor">{contributor}</Row>}
          {books.length > 0 && (
            <Row label={books.length > 1 ? "Rulebooks" : "Rulebook"}>
              <ul>
                {books.map((book) => (
                  <li key={book.id}>
                    <a
                      href={rulebookFile(book.id)}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex max-w-full items-center gap-1.5 underline underline-offset-4"
                    >
                      <span className="min-w-0 break-words">{books.length > 1 ? book.name : rulebookText(book)}</span>
                      <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            </Row>
          )}
        </dl>
      )}
      {notes && <p className="mt-2 whitespace-pre-line break-words leading-relaxed">{notes}</p>}
      {nothingRecorded && (
        <p className="mt-2 text-muted-foreground">
          No acquisition date or notes yet.
          {canEdit && <span className="print:hidden"> Add them from the “...” menu.</span>}
        </p>
      )}
      {rules?.houseRules && (
        <>
          <h3 className="mt-7 mb-2 text-[15px] font-semibold">House rules</h3>
          <p className="whitespace-pre-line break-words leading-relaxed">{rules.houseRules}</p>
        </>
      )}
    </section>
  );
}

/** The "..." in the game page's header: the menu a game has everywhere, for its own page */
export function OwnershipMenu({ game, copy }: { game: GameListData; copy: GameCopy }) {
  const router = useRouter();
  const [actions, dialogs] = useGameActions({
    copy,
    // This page is gone: Back must not return to it
    onDeleted: () => router.replace("/"),
  });
  // Followed only once asked for: the page shows the new details when they are in
  const [refreshing, setRefreshing] = useState(false);
  const queue = useScrapeQueue(refreshing);
  const inQueue = queue.queued.split(",").includes(game.id);
  const refreshDetails = async (id: string) => {
    try {
      await apiFetch(`/api/games/${id}/scrape`, { method: "POST" });
      setRefreshing(true);
      await queue.refresh();
    } catch (error) {
      toastError(error, "Failed to refresh details");
    }
  };

  return (
    <>
      <GameKebab
        {...actions}
        game={game}
        label="Game actions"
        onScrape={(id) => void refreshDetails(id)}
        isInQueue={inQueue}
        isPending={inQueue}
        className="size-10 md:size-9 [&_svg]:size-5"
      />
      {dialogs}
    </>
  );
}
