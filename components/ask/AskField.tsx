"use client";

import { useId, useState, type FormEvent } from "react";
import { ArrowUp, Loader2, Square } from "lucide-react";

import { Button } from "@/components/ui/button";
import { MAX_QUESTION_LENGTH } from "@/lib/chat-types";
import { useOnline } from "@/lib/use-online";
import { cn } from "@/lib/utils";

interface AskFieldProps {
  /** Answers whether the question went out: else it stays in the field */
  onAsk: (text: string) => Promise<boolean>;
  /** While an answer is being written: the button stops it */
  onStop?: () => void;
  /** A question is on its way */
  sending: boolean;
  /** In a chat about one game */
  aboutGame?: boolean;
}

/** Where a question is written, on top of Ask and at the bottom of a chat */
export function AskField({ onAsk, onStop, sending, aboutGame }: AskFieldProps) {
  const [text, setText] = useState("");
  const online = useOnline();
  const id = useId();
  const ready = online && !sending && !onStop && !!text.trim();

  const send = async (event?: FormEvent) => {
    event?.preventDefault();
    // What was typed meanwhile stays
    if (ready && (await onAsk(text.trim()))) setText((now) => (now === text ? "" : now));
  };

  const label = online ? (aboutGame ? "Ask about this game" : "Ask about your games") : "Asking needs a connection";
  return (
    <form
      onSubmit={send}
      className="glass flex min-h-14 items-end gap-2 rounded-[1.75rem] py-1.5 pr-1.5 pl-5 has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-ring"
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        id={id}
        rows={1}
        enterKeyHint="send"
        placeholder={label}
        maxLength={MAX_QUESTION_LENGTH}
        disabled={!online}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Enter also picks a word in some keyboards' suggestions
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void send();
        }}
        className="field-sizing-content max-h-40 min-w-0 flex-1 resize-none self-center bg-transparent py-2.5 text-base leading-6 outline-none! placeholder:text-muted-foreground"
      />
      {onStop ? (
        <Button type="button" variant="ghost" aria-label="Stop" onClick={onStop} className="size-11 rounded-full bg-foreground/12 p-0">
          <Square className="size-4" />
        </Button>
      ) : (
        <Button
          type="submit"
          variant={ready ? "default" : "ghost"}
          aria-label="Ask"
          disabled={!ready}
          className={cn("size-11 rounded-full p-0", !ready && "bg-foreground/12 text-muted-foreground")}
        >
          {sending ? <Loader2 className="size-5 animate-spin" /> : <ArrowUp className="size-5" />}
        </Button>
      )}
    </form>
  );
}
