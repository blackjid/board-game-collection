"use client";

import { ArrowUpRight, Building2, CircleAlert, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const FACTS = [
  {
    Icon: ArrowUpRight,
    title: "What is sent",
    text: "Your question, and what is needed to answer it: games, lists, and plays with players’ names, scores and notes. About one game also its rulebook and house rules. Never emails, passwords or places.",
  },
  {
    Icon: Building2,
    title: "Who gets it",
    text: "OpenAI, the company that makes ChatGPT. It does not train on it, and normally deletes it within 30 days.",
  },
  {
    Icon: UserRound,
    title: "Who sees your chats",
    text: "Only you, in the app. Whoever runs the server could read them there.",
  },
  {
    Icon: CircleAlert,
    title: "Good to know",
    text: "Answers can be wrong. For rules, open the page it shows.",
  },
];

interface BeforeYouAskProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Before the first question. Left out where it is only read again */
  onContinue?: () => void;
}

/** Where a question goes, and who can read it */
export function BeforeYouAsk({ open, onOpenChange, onContinue }: BeforeYouAskProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent fullOnPhone className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{onContinue ? "Before you ask" : "Privacy"}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <ul className="grid gap-5 py-1">
            {FACTS.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-3.5">
                <Icon className="mt-0.5 size-[18px] shrink-0" aria-hidden />
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold">{title}</h3>
                  <p className="text-sm text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </DialogBody>
        <DialogFooter>
          {onContinue ? (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Not now
              </Button>
              <Button onClick={onContinue}>Continue</Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
