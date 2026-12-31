"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, ChevronRight, ExternalLink, MoreVertical, Trash2 } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { AddRulebookDialog } from "@/components/rulebooks/AddRulebookDialog";
import { GameCover } from "@/components/rulebooks/GameCover";
import { HouseRulesDialog } from "@/components/rulebooks/HouseRulesDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch } from "@/lib/api-client";
import { pageWidth } from "@/lib/page-width";
import { rulebookFile, rulebookText, type GameRulebooks, type RulebookData } from "@/lib/rulebook-types";
import { toastError } from "@/lib/toast-error";
import { cn } from "@/lib/utils";

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <div className="flex min-h-12 items-center justify-between gap-3 border-b">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** What "Ask" reads about the rules of one game */
export function GameRulebooksClient({ game, rulebooks, houseRules }: GameRulebooks) {
  const router = useRouter();
  const [open, setOpen] = useState<"add" | "house" | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const close = () => setOpen(null);
  const refresh = () => router.refresh();

  const remove = async (book: RulebookData) => {
    const sure = await confirm({
      title: `Delete ${book.name}?`,
      description: "Its PDF and its text are erased. The game stays.",
      confirmLabel: "Delete rulebook",
      destructive: true,
    });
    if (!sure) return;
    setDeleting(book.id);
    try {
      await apiFetch(`/api/rulebooks/${book.id}`, { method: "DELETE" });
      refresh();
    } catch (error) {
      toastError(error, "Failed to delete the rulebook");
    } finally {
      setDeleting(null);
    }
  };

  const small = "max-md:h-10";
  return (
    <div className="min-h-screen min-w-0 flex-1 bg-background">
      <PageHeader title="Rulebook" width="narrow" back={{ href: "/ask/rulebooks", label: "Rulebooks" }} />
      <main className={cn(pageWidth("narrow"), "pt-2 pb-14")}>
        <Link href={`/game/${game.id}`} className="group flex min-h-14 items-center gap-3.5 rounded-md">
          <GameCover image={game.image} />
          <span className="min-w-0 flex-1 text-base font-semibold break-words group-hover:text-muted-foreground">{game.name}</span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>

        <Section
          title="Official rules"
          action={
            rulebooks.length > 0 && (
              <Button size="sm" variant="ghost" className={small} onClick={() => setOpen("add")}>
                Add another
              </Button>
            )
          }
        >
          {rulebooks.length ? (
            <ul className="divide-y">
              {rulebooks.map((book) => (
                <li key={book.id} className="flex min-h-16 items-center gap-1">
                  <a
                    href={rulebookFile(book.id)}
                    target="_blank"
                    rel="noopener"
                    className="group flex min-w-0 flex-1 items-center gap-3.5 rounded-md py-2"
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center text-muted-foreground">
                      <BookOpen className="size-[18px]" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-[15px] font-medium group-hover:text-muted-foreground">
                        <span className="truncate">{book.name}</span>
                        <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      </span>
                      <span className="block truncate text-[13px] text-muted-foreground">
                        {rulebookText(book)}
                        {book.source && `, from ${book.source}`}
                      </span>
                      <span className="sr-only">(opens the PDF in a new tab)</span>
                    </span>
                  </a>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button variant="ghost" size="icon" className="size-10 md:size-9" />}
                      aria-label={`Actions for ${book.name}`}
                      disabled={deleting !== null}
                    >
                      <MoreVertical className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLinkItem render={<a href={rulebookFile(book.id)} target="_blank" rel="noopener" />}>
                        <BookOpen className="size-4" />
                        Open PDF
                      </DropdownMenuLinkItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => void remove(book)}
                        className="text-destructive focus:text-destructive"
                      >
                        <Trash2 className="size-4" />
                        Delete rulebook
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          ) : (
            <div className="pt-4">
              <p className="text-[15px] text-muted-foreground">
                No rulebook yet. With one, Ask answers rules questions and shows the page.
              </p>
              <Button className="mt-4" onClick={() => setOpen("add")}>
                Add rulebook
              </Button>
            </div>
          )}
        </Section>

        <Section
          title="House rules"
          action={
            <Button size="sm" variant="ghost" className={small} onClick={() => setOpen("house")}>
              {houseRules ? "Edit" : "Add"}
            </Button>
          }
        >
          <p className={cn("pt-4 text-[15px] break-words", houseRules ? "whitespace-pre-line" : "text-muted-foreground")}>
            {houseRules ?? "What you play differently here."}
          </p>
        </Section>
      </main>

      {open === "add" && <AddRulebookDialog game={game} onClose={close} onAdded={refresh} />}
      {open === "house" && <HouseRulesDialog game={game} text={houseRules} onClose={close} onSaved={refresh} />}
      {confirmDialog}
    </div>
  );
}
