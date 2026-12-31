"use client";

import { useOnline } from "@/lib/use-online";

/** Questions to tap */
export function Examples({ questions, onAsk, disabled }: { questions: string[]; onAsk: (text: string) => void; disabled: boolean }) {
  const online = useOnline();
  return (
    <ul aria-label="Examples" className="divide-y">
      {questions.map((question) => (
        <li key={question}>
          <button
            type="button"
            disabled={disabled || !online}
            onClick={() => onAsk(question)}
            className="flex min-h-[52px] w-full items-center rounded-md text-left text-base hover:text-muted-foreground disabled:text-muted-foreground md:text-[15px]"
          >
            {question}
          </button>
        </li>
      ))}
    </ul>
  );
}
