"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  destructive?: boolean;
}

/**
 * Promise-based replacement for window.confirm:
 *
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (!(await confirm({ title: "Delete?", destructive: true }))) return;
 *
 * Render {confirmDialog} once in the component.
 */
// The element to give focus back to: a menu item is gone once its menu closes
function openerOf(rightClicked: Element | null): Element | null {
  const active = document.activeElement;
  const menu = active?.closest("[role=menu]");
  if (!menu) return active === document.body ? rightClicked : active;
  const trigger = document.getElementById(menu.getAttribute("aria-labelledby") ?? "");
  // A context menu has no trigger button: use what was right-clicked
  return trigger ?? rightClicked;
}

function focusTarget(opener: Element | null): HTMLElement | boolean {
  const usable = opener?.isConnected && !opener.matches(":disabled");
  const target = usable ? opener : document.querySelector("main");
  if (!(target instanceof HTMLElement)) return true;
  // Rows and <main> are not focusable by themselves
  if (!target.matches("a[href],button,input,select,textarea,[tabindex]")) target.tabIndex = -1;
  if (target.tabIndex >= 0) return target;
  // Given this one, Base UI would focus the first control inside it
  target.focus({ preventScroll: true });
  return false;
}

export function useConfirm() {
  // Kept after closing, so the text stays during the close animation
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const resolveRef = useRef<((confirmed: boolean) => void) | null>(null);

  const openerRef = useRef<Element | null>(null);
  const rightClickedRef = useRef<Element | null>(null);

  useEffect(() => {
    const remember = (event: Event) => {
      const target = event.target as Element;
      rightClickedRef.current = target.closest("[data-slot=context-menu-trigger]") ?? target;
    };
    document.addEventListener("contextmenu", remember, true);
    return () => document.removeEventListener("contextmenu", remember, true);
  }, []);

  const settle = useCallback((confirmed: boolean) => {
    resolveRef.current?.(confirmed);
    resolveRef.current = null;
    setOpen(false);
  }, []);

  const confirm = useCallback(
    (next: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolveRef.current?.(false);
        resolveRef.current = resolve;
        openerRef.current = openerOf(rightClickedRef.current);
        setOptions(next);
        setOpen(true);
      }),
    []
  );

  // Leaving the page answers "no"
  useEffect(() => () => resolveRef.current?.(false), []);

  const dialog = (
    <AlertDialog open={open} onOpenChange={(next) => !next && settle(false)}>
      <AlertDialogContent
        finalFocus={() => focusTarget(openerRef.current)}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{options?.title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line">
            {options?.description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => settle(true)}
            className={options?.destructive ? buttonVariants({ variant: "destructive" }) : undefined}
          >
            {options?.confirmLabel ?? "Confirm"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return [confirm, dialog] as const;
}
