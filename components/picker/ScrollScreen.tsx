import type { ReactNode } from "react";

/** The picker's main actions */
export const BIG_BUTTON = "h-14 rounded-xl px-5 text-[17px] font-semibold";

/** An outline button that sits over other things, so it must be solid */
export const SOLID = "bg-background dark:bg-background dark:hover:bg-muted";

/**
 * Centres its content, and scrolls when it does not fit. The solo picker blocks
 * touch scrolling everywhere outside `data-allow-scroll`.
 */
export function ScrollScreen({ children }: { children: ReactNode }) {
  return (
    <div data-allow-scroll className="h-full overflow-y-auto overscroll-contain">
      <div className="min-h-full flex flex-col items-center justify-center px-4 sm:px-6 pt-20 pb-8">
        {children}
      </div>
    </div>
  );
}
