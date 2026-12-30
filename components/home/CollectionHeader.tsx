"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import {
  CheckSquare,
  Copy,
  LayoutList,
  Lock,
  LockOpen,
  LogIn,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Printer,
  Search,
  Share2,
  SquareLibrary,
  Table2,
  Trash2,
  X,
} from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { PhoneSearch } from "@/components/home/PhoneSearch";
import { countOf } from "@/components/home/Filters";
import { useSidebar } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SelectionActions, SelectionNotes, selectAllLabel, type SelectionProps } from "@/components/home/SelectionBar";
import { LockedIcon } from "@/components/LockedIcon";
import { SortItems, SortMenu, type SortProps } from "@/components/home/SortControl";
import type { ListDialog } from "@/components/home/ListManagementDialogs";
import { cn } from "@/lib/utils";

export type ViewMode = "card" | "list" | "table";

const VIEWS = [
  { mode: "card", label: "Shelf view", Icon: SquareLibrary },
  { mode: "list", label: "List view", Icon: LayoutList },
  { mode: "table", label: "Table view", Icon: Table2 },
] as const;

/** Whether the header has room for the view switch and "add games"; read when a menu opens */
const isWide = () => window.matchMedia?.("(min-width: 1024px)").matches ?? false;
/** Where the header has no "Pick a game" button */
const noPickButton = () => window.matchMedia?.("(max-width: 767px)").matches ?? false;

interface CollectionHeaderProps {
  title: React.ReactNode;
  count: number;
  showSidebarTrigger: boolean;
  /** Null when there is nothing to search, sort or lay out */
  controls: {
    query: string;
    onQuery: (q: string) => void;
    onClearQuery: () => void;
    filter: React.ReactNode;
    sort: SortProps;
    viewMode: ViewMode;
    onViewMode: (mode: ViewMode) => void;
  } | null;
  onAddGames?: () => void;
  /** Absent where there is nothing to play */
  pickHref?: string;
  /** What it picks from, in the menu's words */
  pickFrom: string;
  showSignIn: boolean;
  onSelectAll?: () => void;
  /** How many "Select all" selects */
  matches: number;
  /** The title says how many are shown, so print leaves the total out */
  narrowed: boolean;
  printLabel: string | null;
  /** A list's own actions, for those who may edit it */
  onListAction?: (action: ListDialog) => void;
  locked: boolean;
  /** Only a list of chosen games can be locked */
  onToggleLock?: () => void;
  canDuplicate: boolean;
  /** Games are selected: the same header, tinted, with their actions */
  selection: SelectionProps | null;
}

/** The menu's content reads the window's width, so it is rendered when open */
function MoreItems({
  controls,
  onAddGames,
  onSelectAll,
  printLabel,
  onListAction,
  locked,
  onToggleLock,
  canDuplicate,
  matches,
  pickHref,
  pickFrom,
  showSignIn,
  searching,
}: CollectionHeaderProps & { searching: boolean }) {
  const narrow = !isWide();
  const pickHere = noPickButton();
  const groups = [
    controls && narrow && (
      <DropdownMenuRadioGroup
        key="view"
        aria-label="View"
        value={controls.viewMode}
        onValueChange={(mode) => controls.onViewMode(mode as ViewMode)}
        className="max-md:grid max-md:grid-cols-3 max-md:gap-1"
      >
        {VIEWS.map(({ mode, label, Icon }) => (
          <DropdownMenuRadioItem
            key={mode}
            value={mode}
            // On a phone the three are side by side, the chosen one tinted
            className="max-md:min-h-15 max-md:flex-col max-md:justify-center max-md:gap-1 max-md:px-0 max-md:text-xs max-md:font-medium max-md:data-checked:bg-foreground/12 max-md:[&>span:first-child]:hidden"
          >
            <Icon className="size-5 md:hidden" aria-hidden />
            {label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    ),
    // What the search box has pushed out of the header
    controls && searching && narrow && <SortItems key="sort" {...controls.sort} />,
    pickHref && (pickHere || (searching && narrow)) && (
      <DropdownMenuLinkItem key="pick" render={<Link href={pickHref} />}>
        <Play className="size-4 shrink-0" />
        <span className="min-w-0 truncate">{pickHere ? `Pick from ${pickFrom}` : "Pick a game"}</span>
      </DropdownMenuLinkItem>
    ),
    searching && narrow && showSignIn && (
      <DropdownMenuLinkItem key="login" render={<Link href="/login" />}>
        <LogIn className="size-4" />
        Sign in
      </DropdownMenuLinkItem>
    ),
    ((onAddGames && narrow) || onSelectAll || printLabel) && [
      onAddGames && narrow && (
        <DropdownMenuItem key="add" onClick={onAddGames}>
          <Plus className="size-4" />
          Add games
        </DropdownMenuItem>
      ),
      onSelectAll && (
        <DropdownMenuItem key="select" onClick={onSelectAll}>
          <CheckSquare className="size-4" />
          {selectAllLabel(matches)}
        </DropdownMenuItem>
      ),
      printLabel && (
        <DropdownMenuItem key="print" onClick={() => window.print()}>
          <Printer className="size-4" />
          {printLabel}
        </DropdownMenuItem>
      ),
    ],
    onListAction && [
      <DropdownMenuItem key="edit" onClick={() => onListAction("edit")}>
        <Pencil className="size-4" />
        Edit list
      </DropdownMenuItem>,
      <DropdownMenuItem key="share" onClick={() => onListAction("share")}>
        <Share2 className="size-4" />
        Share list
      </DropdownMenuItem>,
      canDuplicate && (
        <DropdownMenuItem key="duplicate" onClick={() => onListAction("duplicate")}>
          <Copy className="size-4" />
          Duplicate list
        </DropdownMenuItem>
      ),
      onToggleLock && (
        <DropdownMenuItem key="lock" onClick={onToggleLock}>
          {locked ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
          {locked ? "Unlock list" : "Lock list"}
        </DropdownMenuItem>
      ),
      <DropdownMenuSeparator key="separator" />,
      <DropdownMenuItem
        key="delete"
        onClick={() => onListAction("delete")}
        disabled={locked}
        className="text-destructive focus:text-destructive"
      >
        <Trash2 className="size-4" />
        Delete list
        {locked && <span className="ml-auto text-xs text-muted-foreground">Unlock first</span>}
      </DropdownMenuItem>,
    ],
  ].filter(Boolean);

  return groups.flatMap((group, i) => (i ? [<DropdownMenuSeparator key={i} />, group] : [group]));
}

/**
 * The collection's one header: search, filter, sort, view, add, pick and "...".
 * Search and filter stay while games are selected.
 */
export function CollectionHeader(props: CollectionHeaderProps) {
  const { title, count, showSidebarTrigger, controls, onAddGames, pickHref, showSignIn, selection } =
    props;
  const [searchOpen, setSearchOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const phoneButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const { isMobile } = useSidebar();
  const wantsSearch = !!controls && (searchOpen || controls.query !== "");
  // Below lg the box takes the title's place, once asked for. A phone has it at the bottom
  const searching = wantsSearch && !isMobile;
  const hidden = searching && "md:max-lg:hidden";
  const hasMenu = !!(controls || props.onListAction || props.printLabel);

  const closeSearch = () => {
    controls?.onClearQuery();
    setSearchOpen(false);
  };

  // What was pressed may be gone with the header it was in: take focus back
  const selecting = !!selection;
  const query = controls?.query ?? "";
  const before = useRef({ selecting, query });
  useEffect(() => {
    const was = before.current;
    before.current = { selecting, query };
    const find = (label: string) => () =>
      header.current?.querySelector<HTMLElement>(`[aria-label="${label}"]`);
    const target =
      was.selecting !== selecting
        ? find(selecting ? "Clear selection" : "More actions")
        : was.query && !query
          ? () => (isWide() ? input : isMobile ? phoneButton : openButton).current
          : null;
    if (!target) return;
    // After a closing menu has tried to restore it
    const timer = setTimeout(() => {
      if (document.activeElement === document.body) target()?.focus();
    });
    return () => clearTimeout(timer);
  }, [selecting, query, isMobile]);

  const bar = (
    <PageHeader
      title={title}
      count={
        selection ? undefined : props.narrowed ? (
          <>
            {/* The one place a phone says it, for a search and for filters */}
            <span className="md:hidden print:hidden">{countOf(props.matches, count)}</span>
            <span className="max-md:hidden">{count}</span>
          </>
        ) : (
          // A phone gives it in the list of lists
          <span className="[@media_screen]:max-md:hidden">{count}</span>
        )
      }
      mark={!selection && props.locked && <LockedIcon />}
      showSidebarTrigger={showSidebarTrigger && !selection}
      // Who gets the sidebar gets the panel
      sheetLabel={showSidebarTrigger && !selection ? "Show lists" : undefined}
      leading={
        selection && (
          <Button
            variant="ghost"
            className="size-10 md:size-9"
            aria-label="Clear selection"
            onClick={selection.onClear}
          >
            <X className="size-[18px]" />
          </Button>
        )
      }
      className={cn(
        selection && "bg-muted",
        props.narrowed && "print:[&_[data-count]]:hidden",
        searching && "md:max-lg:[&_[data-page-title]]:min-w-0 md:max-lg:[&_[data-page-title]+div]:flex-1",
        // The box takes the title's place; how many are selected stays
        searching &&
          (selection
            ? "md:max-lg:[&_[data-page-title]]:flex-none md:max-lg:[&_[data-page-title]]:basis-auto md:max-lg:[&_[data-word]]:sr-only"
            : "[@media_screen]:md:max-lg:[&_[data-page-title]]:sr-only")
      )}
    >
      {controls && (
        <>
          <div className={cn("relative min-w-0 max-md:hidden lg:block lg:w-40 xl:mr-2 xl:w-64", searching ? "md:max-lg:flex-1" : "max-lg:hidden")}>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={input}
              type="text"
              placeholder="Search games..."
              aria-label="Search games"
              value={controls.query}
              onChange={(e) => {
                // Stays open when emptied, also when the query came with the URL
                setSearchOpen(true);
                controls.onQuery(e.target.value);
              }}
              onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              className={cn("h-10 pl-9 md:h-9", controls.query || searchOpen ? "pr-10" : "pr-3")}
            />
            {(controls.query || searchOpen) && (
              <Button
                variant="ghost"
                size="icon"
                onClick={closeSearch}
                className={cn("absolute right-0.5 top-1/2 size-9 -translate-y-1/2 md:size-8", !controls.query && "lg:hidden")}
                aria-label={controls.query ? "Clear search" : "Close search"}
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
          {!searching && (
            <Button
              ref={openButton}
              variant="ghost"
              className="size-9 max-md:hidden lg:hidden"
              aria-label="Open search"
              onClick={() => {
                // Focused within the tap, or a phone opens no keyboard
                flushSync(() => setSearchOpen(true));
                input.current?.focus();
              }}
            >
              <Search className="size-4" />
            </Button>
          )}
          {controls.filter}
        </>
      )}
      {selection ? (
        <SelectionActions {...selection} />
      ) : (
        <>
      {controls && (
        <>
          <div className={cn("contents", searching && "md:max-lg:hidden")}>
            <SortMenu {...controls.sort} />
          </div>
          <div role="group" aria-label="View" className="mx-1 flex rounded-lg bg-muted p-0.5 max-lg:hidden">
            {VIEWS.map(({ mode, label, Icon }) => (
              <Button
                key={mode}
                variant="ghost"
                className={cn(
                  "h-8 w-9 rounded-md p-0",
                  controls.viewMode === mode
                    ? "bg-background shadow-sm hover:bg-background dark:hover:bg-background"
                    : "text-muted-foreground"
                )}
                aria-pressed={controls.viewMode === mode}
                aria-label={label}
                title={label}
                onClick={() => controls.onViewMode(mode)}
              >
                <Icon className="size-4" />
              </Button>
            ))}
          </div>
        </>
      )}
      {onAddGames && (
        <Button
          variant="ghost"
          className="size-9 max-lg:hidden"
          onClick={onAddGames}
          aria-label="Add games"
          title="Add games"
        >
          <Plus className="size-[18px]" />
        </Button>
      )}
      {pickHref && (
        <Button
          // On a phone it is a tab
          className={cn("h-9 px-4 max-md:hidden", hidden)}
          render={<Link href={pickHref} />}
        >
          Pick a game
        </Button>
      )}
      {showSignIn && (
        <Button
          variant="outline"
          className={cn("h-10 min-w-10 px-2 max-md:rounded-full max-md:border-0 max-md:bg-transparent max-md:shadow-none md:h-9 md:px-3", hidden)}
          render={<Link href="/login" />}
        >
          <LogIn className="size-4" />
          <span className="max-md:sr-only">Sign in</span>
        </Button>
      )}
      {hasMenu && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" className="size-10 md:size-9" aria-label="More actions" />}
          >
            <MoreVertical className="size-[18px]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 max-md:w-66">
            <MoreItems {...props} searching={searching} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
        </>
      )}
    </PageHeader>
  );

  return (
    <>
      <div ref={header} className="contents">
        {bar}
      </div>
      {/* Always there, so that a screen reader hears it change. Wider windows have FilterSummary's */}
      <p role="status" className="sr-only md:hidden print:hidden">
        {props.narrowed && !selection && `${countOf(props.matches, count)} games`}
      </p>
      {selection && <SelectionNotes {...selection} />}
      {controls && (
        <PhoneSearch
          query={controls.query}
          count={countOf(props.matches, count)}
          onQuery={(q) => {
            // Stays open when emptied, also when the query came with the URL
            setSearchOpen(true);
            controls.onQuery(q);
          }}
          open={wantsSearch && !!isMobile}
          onOpen={() => setSearchOpen(true)}
          onClose={closeSearch}
          input={phoneInput}
          button={phoneButton}
        />
      )}
    </>
  );
}
