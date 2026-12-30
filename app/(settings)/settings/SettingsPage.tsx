"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/components/PageHeader";
import { pageWidth } from "@/lib/page-width";
import { cn } from "@/lib/utils";

interface Selection {
  /** 0 leaves the header as it was */
  count: number;
  total: number;
  disabled?: boolean;
  onToggleAll: () => void;
  onClear: () => void;
  /** The bulk actions */
  actions: React.ReactNode;
}

interface SettingsPageProps {
  title: string;
  count?: number;
  /** Header controls; the "..." menu last */
  actions?: React.ReactNode;
  /** While rows are selected the header is theirs, so the list does not move */
  selection?: Selection;
  description?: React.ReactNode;
  children: React.ReactNode;
}

/** A settings section: its header and one centred column */
export function SettingsPage({
  title,
  count,
  actions,
  selection,
  description,
  children,
}: SettingsPageProps) {
  const selected = selection?.count ? selection : undefined;
  const selecting = !!selected;
  const wasSelecting = useRef(false);

  // The selection's controls are gone: don't leave the focus nowhere
  useEffect(() => {
    if (wasSelecting.current && !selecting && document.activeElement === document.body) {
      focusList();
    }
    wasSelecting.current = selecting;
  }, [selecting]);

  return (
    <>
      <PageHeader
        width="narrow"
        title={selected ? `${selected.count} selected` : title}
        count={selected ? undefined : count}
        className={selected && "bg-muted"}
        showSidebarTrigger={!selected}
        phoneBack={selected ? undefined : { href: "/settings", label: "Settings" }}
        backWithin={/^\/settings/}
        leading={
          selected && (
            <Button
              variant="ghost"
              size="icon"
              className="-ml-2 size-10 md:size-9"
              aria-label="Clear selection"
              onClick={selected.onClear}
              disabled={selected.disabled}
            >
              <X className="size-4" />
            </Button>
          )
        }
      >
        {selected ? (
          // Keyed: a button must not turn into another under the focus
          <div key="selection" className="flex items-center gap-2 [&>button]:max-md:h-10">
            <label className="flex h-10 min-w-10 cursor-pointer items-center justify-center gap-2 px-2 text-sm font-medium">
              <Checkbox
                checked={selected.count === selected.total}
                indeterminate={selected.count < selected.total}
                onCheckedChange={selected.onToggleAll}
                disabled={selected.disabled}
                aria-label="Select all"
                className="relative after:absolute after:-inset-3"
              />
              <span aria-hidden className="max-sm:hidden">
                Select all
              </span>
            </label>
            {selected.actions}
          </div>
        ) : (
          actions && (
            <div key="page" className="flex items-center gap-1 md:gap-2">
              {actions}
            </div>
          )
        )}
      </PageHeader>
      <div className={cn(pageWidth("narrow"), "pt-1 pb-12")}>
        {description && <p className="mb-4 text-[15px] text-muted-foreground">{description}</p>}
        {children}
      </div>
    </>
  );
}

/** Where focus goes when what had it is removed: the list's "...", else the page */
export function listFocusTarget() {
  return document.querySelector<HTMLElement>("[data-list-menu]") ?? document.getElementById("content");
}

export const focusList = () => listFocusTarget()?.focus();

interface SettingGroupProps {
  title: string;
  /** A short value: beside the title on phones too */
  inline?: boolean;
  help?: React.ReactNode;
  /** At the right of the title; under it on phones */
  control?: React.ReactNode;
  /** Full width, under both */
  children?: React.ReactNode;
}

/** One setting or group of them, between thin lines */
export function SettingGroup({ title, inline, help, control, children }: SettingGroupProps) {
  return (
    // Under the title alone a phone needs no line
    <section className="space-y-4 border-t py-5 max-md:first:border-t-0 max-md:first:pt-2">
      <div
        className={cn(
          "flex gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-8",
          inline ? "items-center justify-between" : "flex-col"
        )}
      >
        <div className="min-w-0 sm:flex-1">
          <h2 className="text-[15px] font-medium">{title}</h2>
          {help && <p className="mt-1 text-sm text-muted-foreground">{help}</p>}
        </div>
        {control && <div className="flex min-w-0 shrink-0 items-center gap-2">{control}</div>}
      </div>
      {children}
    </section>
  );
}

/** The header's main action: only its icon on a phone */
export function MainAction({
  icon: Icon,
  label,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button onClick={onClick} aria-label={label} className="max-sm:size-10 max-sm:p-0">
      <Icon className="size-4 sm:hidden" />
      <span className="max-sm:hidden">{label}</span>
    </Button>
  );
}
