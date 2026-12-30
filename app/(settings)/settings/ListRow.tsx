"use client";

import { useLayoutEffect, useRef } from "react";
import { MoreVertical, SquareCheck, SquareMinus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { focusList } from "./SettingsPage";

interface ListRowProps {
  /** Avatar, icon or cover */
  leading: React.ReactNode;
  name: React.ReactNode;
  details?: React.ReactNode;
  /** Columns at the right */
  meta?: React.ReactNode;
  /** Its checkbox takes the leading's place on hover, focus or while selecting */
  select?: {
    label: string;
    checked: boolean;
    selecting: boolean;
    disabled?: boolean;
    onToggle: () => void;
  };
  menuLabel: string;
  /** The same for the "..." and the right click */
  actions: (
    Item: typeof DropdownMenuItem | typeof ContextMenuItem,
    Separator: typeof DropdownMenuSeparator | typeof ContextMenuSeparator
  ) => React.ReactNode;
}

/** A row of the lists in settings: players, users, locations, pick sessions */
export function ListRow({ leading, name, details, meta, select, menuLabel, actions }: ListRowProps) {
  const row = useRef<HTMLDivElement>(null);

  // A deleted row hands the focus to its neighbour
  useLayoutEffect(() => {
    const node = row.current;
    return () => {
      if (!node?.contains(document.activeElement)) return;
      const next = node.nextElementSibling ?? node.previousElementSibling;
      const menu = next?.querySelector<HTMLElement>("[data-row-menu]");
      if (menu) menu.focus();
      // After the removal, when the page shows what is left
      else setTimeout(focusList);
    };
  }, []);

  // A phone has no hover to find the checkbox with
  const items = (
    Item: Parameters<ListRowProps["actions"]>[0],
    Separator: Parameters<ListRowProps["actions"]>[1]
  ) => (
    <>
      {select && (
        <>
          <Item onClick={select.onToggle} disabled={select.disabled}>
            {select.checked ? <SquareMinus className="size-4" /> : <SquareCheck className="size-4" />}
            {select.checked ? "Deselect" : "Select"}
          </Item>
          <Separator />
        </>
      )}
      {actions(Item, Separator)}
    </>
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger
        ref={row}
        className={cn(
          "group -mx-3 flex min-h-14 cursor-default items-center gap-4 rounded-[10px] px-3 py-2 hover:bg-card data-popup-open:bg-card",
          select?.checked && "bg-muted/60 hover:bg-muted/60"
        )}
      >
        <span className="relative flex shrink-0">
          <span
            className={cn(
              // isolate: a cover's z-index must not reach over the checkbox
              "isolate flex",
              select &&
                (select.selecting
                  ? "invisible"
                  : !select.disabled &&
                    "group-hover:opacity-0 group-has-[[data-slot=checkbox]:focus-visible]:opacity-0")
            )}
          >
            {leading}
          </span>
          {select && (
            <Checkbox
              checked={select.checked}
              onCheckedChange={select.onToggle}
              disabled={select.disabled}
              aria-label={select.label}
              // The ::after is the finger's target
              className={cn(
                "absolute inset-0 m-auto after:absolute after:-inset-3",
                !select.selecting &&
                  // Disabled during a bulk action, it must not show through
                  "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-0"
              )}
            />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[15px] font-medium">{name}</div>
          {details && <div className="text-[13px] text-muted-foreground">{details}</div>}
        </div>

        {meta && <div className="flex shrink-0 items-center gap-4 text-sm text-muted-foreground">{meta}</div>}

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="size-10 shrink-0 md:size-9 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
              />
            }
            data-row-menu
            aria-label={menuLabel}
          >
            <MoreVertical className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {items(DropdownMenuItem, DropdownMenuSeparator)}
          </DropdownMenuContent>
        </DropdownMenu>
      </ContextMenuTrigger>
      <ContextMenuContent>{items(ContextMenuItem, ContextMenuSeparator)}</ContextMenuContent>
    </ContextMenu>
  );
}

export function Initial({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-8 place-items-center rounded-full bg-muted text-[13px] font-semibold text-muted-foreground"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** A list's "..." in the page header: the way into selecting without a pointer to hover */
export function ListMenu({
  onSelectAll,
  disabled,
  children,
}: {
  onSelectAll: () => void;
  disabled?: boolean;
  /** Further items, below */
  children?: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="size-10 md:size-9" />}
        aria-label="More actions"
        data-list-menu
        disabled={disabled}
      >
        <MoreVertical className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onSelectAll}>
          <SquareCheck className="size-4" />
          Select all
        </DropdownMenuItem>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
