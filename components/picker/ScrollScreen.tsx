import type { ReactNode } from "react";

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
