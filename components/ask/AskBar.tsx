"use client";

import { AskError } from "@/components/ask/AskError";
import { AskField } from "@/components/ask/AskField";
import { pageWidth } from "@/lib/page-width";
import { useKeyboard } from "@/lib/use-keyboard";
import { cn } from "@/lib/utils";

/** The field of a chat, always in sight at the bottom, above the keyboard */
export function AskBar({ error, ...field }: React.ComponentProps<typeof AskField> & { error: unknown }) {
  const keyboard = useKeyboard();
  return (
    <div
      data-ask-field
      style={keyboard ? { bottom: keyboard } : undefined}
      className="pointer-events-none sticky bottom-0 z-20 bg-linear-to-t from-background via-background/85 to-transparent pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-6 print:hidden"
    >
      <div className={cn(pageWidth("narrow"), "[&>*]:pointer-events-auto")}>
        <AskError error={error} className="mb-3 rounded-xl bg-background" />
        <AskField {...field} />
      </div>
    </div>
  );
}
