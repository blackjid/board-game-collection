"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, HandHelping, MoreVertical, Pencil, Plus, Trash2, Undo2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorNote } from "@/components/ErrorNote";
import { LendDialog } from "@/components/LendDialog";
import { DeleteGameDialog } from "@/components/DeleteGameDialog";
import { apiFetch } from "@/lib/api-client";
import { formatDay } from "@/lib/format-day";
import { useResetOnOpen } from "@/lib/hooks";
import type { LoanData } from "@/lib/loans";
import { returnGame } from "@/lib/return-game";
import { removeFromCollection } from "@/lib/remove-from-collection";
import { toastError } from "@/lib/toast-error";
import { onFormSubmit } from "@/lib/utils";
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
}: {
  game: GameRef;
  /** Null when the game was never in the collection */
  ownership: Ownership | null;
  lists?: { name: string; slug: string; contributor?: string }[];
  /** The open one first */
  loans?: LoanData[];
  canEdit: boolean;
}) {
  const { saving, change } = useChange();
  const { previouslyOwned, acquisitionDate, notes, contributor } = ownership ?? {};
  const lent = loans.find((loan) => !loan.returnedAt);
  const past = loans.filter((loan) => loan.returnedAt);
  const nothingRecorded = !!ownership && !loans.length && !acquisitionDate && !notes && !contributor;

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
      {(acquisitionDate || contributor || lists.length > 0 || loans.length > 0) && (
        <dl>
          {lent && (
            <Row label="Lent to">
              {lent.to}, since {formatDay(new Date(lent.lentAt))}
              {lent.note && <span className="block text-muted-foreground">{lent.note}</span>}
            </Row>
          )}
          {acquisitionDate && <Row label="Acquired">{formatDay(new Date(acquisitionDate))}</Row>}
          {contributor && <Row label="Contributor">{contributor}</Row>}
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
        </dl>
      )}
      {notes && <p className="mt-2 whitespace-pre-line break-words leading-relaxed">{notes}</p>}
      {nothingRecorded && (
        <p className="mt-2 text-muted-foreground">
          No acquisition date or notes yet.
          {canEdit && <span className="print:hidden"> Add them from the “...” menu.</span>}
        </p>
      )}
    </section>
  );
}

function EditOwnershipDialog({
  open,
  onOpenChange,
  game,
  ownership,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game: GameRef;
  ownership: Ownership;
}) {
  const router = useRouter();
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useResetOnOpen(open, game.id, () => {
    setDate(ownership.acquisitionDate ?? "");
    setNotes(ownership.notes ?? "");
    setError(null);
  });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/games/${game.id}/ownership`, {
        method: "PATCH",
        body: { acquisitionDate: date || null, notes },
      });
      onOpenChange(false);
      router.refresh();
    } catch (error) {
      setError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent fullOnPhone className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Collection details</DialogTitle>
          <DialogDescription>
            About your copy of &quot;{game.name}&quot;. Only signed-in people see this.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(save)} className="grid min-w-0 gap-4">
          <DialogBody>
            <div className="space-y-1.5">
              <Label htmlFor="acquired">Acquired on</Label>
              <Input
                id="acquired"
                type="date"
                className="w-44"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownership-notes">Notes</Label>
              <textarea
                id="ownership-notes"
                rows={3}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm"
              />
            </div>
            <ErrorNote error={error} fallback="Failed to save" />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The "..." in the game page's header: what can be done with the collection's copy */
export function OwnershipMenu({
  game,
  ownership,
  loan,
}: {
  /** The open one */
  loan?: LoanData;
  game: GameRef;
  /** Null when the game was never in the collection */
  ownership: Ownership | null;
}) {
  const router = useRouter();
  const { saving, change } = useChange();
  const [dialog, setDialog] = useState<"edit" | "lend" | "delete" | null>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" className="size-10 md:size-9" aria-label="Collection actions" />
          }
        >
          <MoreVertical className="size-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {loan ? (
            <>
              <DropdownMenuItem onClick={() => void returnGame(game, () => router.refresh())}>
                <Undo2 className="size-4" />
                Mark as returned
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("lend")}>
                <HandHelping className="size-4" />
                Edit loan
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : (
            ownership &&
            !ownership.previouslyOwned && (
              <DropdownMenuItem onClick={() => setDialog("lend")}>
                <HandHelping className="size-4" />
                Lend
              </DropdownMenuItem>
            )
          )}
          {ownership && (
            <>
              <DropdownMenuItem onClick={() => setDialog("edit")}>
                <Pencil className="size-4" />
                Edit collection details
              </DropdownMenuItem>
              {ownership.previouslyOwned ? (
                <DropdownMenuItem
                  disabled={saving}
                  onClick={() => void change(`/api/games/${game.id}/ownership`, { owned: true })}
                >
                  <Undo2 className="size-4" />
                  I own this again
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onClick={() => void removeFromCollection(game, () => router.refresh())}>
                  <Archive className="size-4" />
                  Remove from collection
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            onClick={() => setDialog("delete")}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="size-4" />
            Delete game
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {ownership && (
        <EditOwnershipDialog
          open={dialog === "edit"}
          onOpenChange={(open) => !open && setDialog(null)}
          game={game}
          ownership={ownership}
        />
      )}
      {dialog === "lend" && (
        <LendDialog game={game} loan={loan} onClose={() => setDialog(null)} onSaved={() => router.refresh()} />
      )}
      {dialog === "delete" && (
        <DeleteGameDialog
          game={game}
          owned={!!ownership && !ownership.previouslyOwned}
          onClose={() => setDialog(null)}
          // This page is gone: Back must not return to it
          onDeleted={() => router.replace("/")}
        />
      )}
    </>
  );
}
