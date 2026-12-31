/** The one look of what is filled in or chosen on a full screen of a phone, and of the play form */

export const PHONE_HEADING = "text-base font-semibold";

/**
 * A few choices side by side: radio labels, one always chosen, or buttons with
 * aria-pressed that can all be off, so the one that is on stands out more
 */
export const SEGMENTS = "grid auto-cols-fr grid-flow-col rounded-xl bg-muted p-1";
export const SEGMENT =
  "flex min-h-10 min-w-0 cursor-pointer items-center justify-center rounded-lg px-1 text-sm font-medium text-muted-foreground outline-none has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-foreground aria-pressed:text-background";
