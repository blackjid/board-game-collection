import { CheckSquare, ListPlus, Loader2, MoreVertical, RefreshCw, Trash2, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BULK_GAME_LIMIT_MESSAGE, MAX_BULK_GAMES } from "@/lib/collection-requests";
import { pageWidth } from "@/lib/page-width";
import { cn } from "@/lib/utils";

export interface SelectionProps {
  /** Selected games on screen: what the actions work on */
  count: number;
  /** Selected games the filters hide: left alone, and said so */
  hidden: number;
  running: boolean;
  /** How many "Select all" selects */
  matches: number;
  isViewingList: boolean;
  /** Nobody brings the games of a wishlist */
  hasContributors: boolean;
  /** The list on screen keeps its games */
  locked: boolean;
  hasManualLists: boolean;
  onSelectAll: () => void;
  onScrape: () => void;
  onAddToList: () => void;
  onChangeContributor: () => void;
  onRemove: () => void;
  onClear: () => void;
}

export const selectAllLabel = (count: number) => `Select all ${count} game${count === 1 ? "" : "s"}`;

/** The actions on the selected games, each a button or, on a phone, a menu entry */
function actions({
  count,
  running,
  isViewingList,
  locked,
  hasManualLists,
  onScrape,
  onAddToList,
  onRemove,
}: SelectionProps) {
  const overListLimit = count > MAX_BULK_GAMES;
  const idle = running || count === 0;

  return [
    hasManualLists && {
      label: "Add to list",
      short: "Add to list",
      Icon: ListPlus,
      onClick: onAddToList,
      disabled: idle || overListLimit,
    },
    {
      label: "Refresh details",
      short: "Refresh details",
      Icon: running ? Loader2 : RefreshCw,
      onClick: onScrape,
      disabled: idle,
    },
    isViewingList && !locked && {
      label: "Remove from list",
      short: "Remove",
      Icon: Trash2,
      onClick: onRemove,
      disabled: idle || overListLimit,
    },
  ].filter((action) => !!action);
}

/** The menu's content reads the window's width, so it is rendered when open */
function MoreItems(props: SelectionProps) {
  const { count, running, matches, hasContributors, onSelectAll, onChangeContributor } = props;
  const phone = window.matchMedia?.("(max-width: 639px)").matches ?? false;

  return (
    <>
      {phone &&
        actions(props).map(({ label, Icon, onClick, disabled }) => (
          <DropdownMenuItem key={label} onClick={onClick} disabled={disabled}>
            <Icon className="size-4" />
            {label}
          </DropdownMenuItem>
        ))}
      <DropdownMenuItem onClick={onSelectAll} disabled={running}>
        <CheckSquare className="size-4" />
        {selectAllLabel(matches)}
      </DropdownMenuItem>
      {hasContributors && (
        <DropdownMenuItem
          onClick={onChangeContributor}
          disabled={running || count === 0 || count > MAX_BULK_GAMES}
        >
          <User className="size-4" />
          Change contributor
        </DropdownMenuItem>
      )}
    </>
  );
}

/** The header's controls while games are selected, the "..." last */
export function SelectionActions(props: SelectionProps) {
  return (
    <>
      {actions(props).map(({ label, short, Icon, onClick, disabled }) => (
        <Button
          key={label}
          variant="ghost"
          className="h-9 min-w-9 px-2 max-sm:hidden xl:px-3"
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
          title={label}
        >
          <Icon className={cn("size-4", Icon === Loader2 && "animate-spin")} />
          <span className="hidden xl:inline">{short}</span>
        </Button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" className="size-10 md:size-9" aria-label="More selection actions" />}
        >
          <MoreVertical className="size-[18px]" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56 max-md:w-66">
          <MoreItems {...props} />
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** What the actions leave out, under the header */
export function SelectionNotes({ count, hidden, isViewingList, hasManualLists }: SelectionProps) {
  const overListLimit = count > MAX_BULK_GAMES && (hasManualLists || isViewingList);
  if (!hidden && !overListLimit) return null;

  return (
    <div className={cn(pageWidth(), "space-y-1 bg-muted py-2 text-xs text-warning print:hidden")}>
      {hidden > 0 && (
        <p>
          {count > 0
            ? `${hidden} more selected but hidden by filters: not affected`
            : `${hidden} selected, hidden by filters`}
        </p>
      )}
      {overListLimit && (
        <p role="status">{BULK_GAME_LIMIT_MESSAGE} for list changes. Filter or deselect games.</p>
      )}
    </div>
  );
}
