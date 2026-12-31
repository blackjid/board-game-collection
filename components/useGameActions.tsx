"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { DeleteGameDialog } from "@/components/DeleteGameDialog";
import { EditCopyDialog } from "@/components/EditCopyDialog";
import type { GameMenuProps } from "@/components/GameMenuItems";
import { ImageEditorDialog } from "@/components/home/ImageEditorDialog";
import { LendDialog } from "@/components/LendDialog";
import { apiFetch } from "@/lib/api-client";
import { isOwned, type GameListData } from "@/lib/game-data";
import { useStableCallback } from "@/lib/hooks";
import { useHasAsk } from "@/lib/signed-in";
import type { LoanData } from "@/lib/loans";
import type { Ownership } from "@/lib/ownership";
import { ownAgain, removeFromCollection } from "@/lib/remove-from-collection";
import { returnGame } from "@/lib/return-game";
import { toastError } from "@/lib/toast-error";

/** What the lists do not carry about the collection's copy of a game */
export interface GameCopy {
  ownership: Ownership | null;
  /** The open one */
  loan: LoanData | null;
}

type Open =
  | { what: "lend" | "delete" | "cover"; game: GameListData }
  | { what: "loan"; game: GameListData; loan: LoanData }
  | { what: "details"; game: GameListData; ownership: Ownership };

/**
 * The actions of a game's menu that work the same wherever the menu is, and
 * the dialogs they open. The callbacks keep their identity.
 */
export function useGameActions({
  copy,
  onDeleted,
}: {
  /** When the page already has it; otherwise it is asked for when needed */
  copy?: GameCopy;
  onDeleted?: () => void;
} = {}) {
  const router = useRouter();
  const hasAsk = useHasAsk();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const refresh = () => router.refresh();

  const withCopy = async (game: GameListData, show: (copy: GameCopy) => void) => {
    try {
      show(copy ?? (await apiFetch<GameCopy>(`/api/games/${game.id}/ownership`)));
    } catch (error) {
      toastError(error, "Failed to open");
    }
  };

  const openRulebook = useStableCallback((game: GameListData) => router.push(`/ask/rulebooks/${game.id}`));
  const actions = {
    onRulebook: hasAsk ? openRulebook : undefined,
    onLend: useStableCallback((game: GameListData) => setOpen({ what: "lend", game })),
    onReturn: useStableCallback((game: GameListData) => void returnGame(game, refresh)),
    onEditLoan: useStableCallback((game: GameListData) =>
      void withCopy(game, ({ loan }) => (loan ? setOpen({ what: "loan", game, loan }) : refresh()))
    ),
    onEditDetails: useStableCallback((game: GameListData) =>
      void withCopy(game, ({ ownership }) =>
        ownership ? setOpen({ what: "details", game, ownership }) : refresh()
      )
    ),
    onEditImages: useStableCallback((game: GameListData) => setOpen({ what: "cover", game })),
    onOwnAgain: useStableCallback((game: GameListData) => void ownAgain(game, refresh)),
    onRemoveFromCollection: useStableCallback((game: GameListData) =>
      void removeFromCollection(game, refresh)
    ),
    onDeleteGame: useStableCallback((game: GameListData) => setOpen({ what: "delete", game })),
  } satisfies Partial<GameMenuProps>;

  const dialogs = open && (
    <>
      {open.what === "lend" && <LendDialog game={open.game} onClose={close} onSaved={refresh} />}
      {open.what === "loan" && (
        <LendDialog game={open.game} loan={open.loan} onClose={close} onSaved={refresh} />
      )}
      {open.what === "details" && (
        <EditCopyDialog game={open.game} ownership={open.ownership} onClose={close} onSaved={refresh} />
      )}
      {open.what === "cover" && <ImageEditorDialog game={open.game} onClose={close} onSave={refresh} />}
      {open.what === "delete" && (
        <DeleteGameDialog
          game={open.game}
          owned={isOwned(open.game)}
          onClose={close}
          onDeleted={onDeleted ?? refresh}
        />
      )}
    </>
  );

  return [actions, dialogs] as const;
}
