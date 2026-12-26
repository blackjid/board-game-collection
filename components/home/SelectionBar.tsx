import { ChevronDown, FolderPlus, Loader2, RefreshCw, Trash2, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface SelectionBarProps {
  /** Selected games on screen: what the actions work on */
  count: number;
  /** Selected games the filters hide: left alone, and said so */
  hidden: number;
  running: boolean;
  isViewingList: boolean;
  hasManualLists: boolean;
  onScrape: () => void;
  onAddToList: () => void;
  onChangeContributor: () => void;
  onRemove: () => void;
  onClear: () => void;
}

export function SelectionBar({
  count,
  hidden,
  running,
  isViewingList,
  hasManualLists,
  onScrape,
  onAddToList,
  onChangeContributor,
  onRemove,
  onClear,
}: SelectionBarProps) {
  return (
    <>
      <div className="h-4 w-px bg-border" />
      {hidden > 0 && (
        <span className="text-xs text-amber-600 dark:text-amber-500">
          {count > 0
            ? `${hidden} more selected but hidden by filters: not affected`
            : `${hidden} selected, hidden by filters`}
        </span>
      )}
      {count > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2" disabled={running}>
              Actions ({count})
              <ChevronDown className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={onScrape}>
              <RefreshCw className="size-4" />
              Scrape Selected
            </DropdownMenuItem>
            {hasManualLists && (
              <DropdownMenuItem onClick={onAddToList}>
                <FolderPlus className="size-4" />
                Add to List
              </DropdownMenuItem>
            )}
            {isViewingList && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onChangeContributor}>
                  <User className="size-4" />
                  Change Contributor
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={onRemove}
                  disabled={running}
                  className="text-destructive focus:text-destructive"
                >
                  {running ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  Remove from List
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={onClear}
        className="text-xs"
      >
        Clear
      </Button>
    </>
  );
}
