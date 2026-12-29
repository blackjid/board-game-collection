"use client";

import { useEffect, useId, useState } from "react";
import Image from "next/image";
import { Minus, Plus, TriangleAlert, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import {
  SMART_RULES,
  isRuleType,
  isRuleValue,
  readRule,
  ruleConfig,
  ruleInfo,
  type RuleType,
} from "@/lib/smart-list-rules";
import { cn } from "@/lib/utils";

const BY_HAND = "manual";

/** The rule as the form holds it: `value` is what is typed */
export interface RuleDraft {
  type: RuleType | typeof BY_HAND | "";
  value: string;
}

export const BY_HAND_DRAFT: RuleDraft = { type: BY_HAND, value: "" };

const startDraft = (type: RuleType): RuleDraft => ({
  type,
  value: String(ruleInfo(type).param?.fallback ?? ""),
});

/** A stored rule as a draft; nothing chosen when it cannot be read */
export function ruleDraft(type?: string | null, config?: string | null): RuleDraft {
  const rule = readRule(type, config);
  if (!rule) return { type: "", value: "" };
  return { type: rule.type, value: ruleInfo(rule.type).param ? String(rule.value) : "" };
}

/** The rule to send; null while the draft is not a complete one */
export function draftRule({ type, value }: RuleDraft) {
  if (!isRuleType(type)) return null;
  if (!ruleInfo(type).param) return { type, config: {} };
  const number = value.trim() ? Number(value) : NaN;
  return isRuleValue(type, number) ? { type, config: ruleConfig({ type, value: number }) } : null;
}

export function PlayHistoryWarning() {
  return (
    <p role="note" className="flex gap-2 rounded-lg bg-amber-500/10 p-3 text-xs">
      <TriangleAlert className="size-4 shrink-0 text-warning" />
      This rule uses play history: anyone who can view the list will learn something about which
      games have been played.
    </p>
  );
}

/** A new list: who chooses its games */
export function ChooserFields({
  draft,
  onChange,
  isWishlist,
}: {
  isWishlist: boolean;
  draft: RuleDraft;
  onChange: (draft: RuleDraft) => void;
}) {
  const byHand = draft.type === BY_HAND;
  // The rule and number come back with "A rule chooses"
  const [kept, setKept] = useState<RuleDraft | null>(null);
  const options = [
    {
      label: "I choose them",
      checked: byHand,
      choose: () => {
        setKept(draft);
        onChange(BY_HAND_DRAFT);
      },
    },
    {
      label: "A rule chooses",
      Icon: Zap,
      checked: !byHand,
      choose: () => onChange(kept ?? startDraft("top_played")),
    },
  ];
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">Games</legend>
      <div className="grid grid-cols-2 rounded-xl bg-muted p-1">
        {options.map(({ label, Icon, checked, choose }) => (
          <label
            key={label}
            className="flex min-h-10 cursor-pointer items-center justify-center rounded-lg px-2 gap-2 text-center text-sm font-medium text-muted-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name="list-chooser"
              className="sr-only"
              checked={checked}
              onChange={choose}
            />
            {Icon && <Icon className="size-4" aria-hidden />}
            {label}
          </label>
        ))}
      </div>
      {byHand && (
        <p className="pt-3 text-sm text-muted-foreground">
          Starts empty. Add games from the list{!isWishlist && ", or select them in your collection"}.
        </p>
      )}
    </fieldset>
  );
}

/** The rules, the chosen one with its setting in its sentence, and what it matches */
export function SmartRuleFields({
  draft,
  onChange,
  legend = "Rule",
}: {
  draft: RuleDraft;
  onChange: (draft: RuleDraft) => void;
  /** Hidden where the choice above already says what these are */
  legend?: string | null;
}) {
  return (
    <div className="space-y-2">
      <fieldset className="min-w-0">
        <legend className={cn("mb-1.5 text-sm font-medium", !legend && "sr-only")}>
          {legend ?? "Rule"}
        </legend>
        {(Object.keys(SMART_RULES) as RuleType[]).map((type) => {
          const checked = draft.type === type;
          return (
            <div
              key={type}
              className={cn(
                "flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-lg px-2.5",
                checked && "bg-muted"
              )}
            >
              <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-sm font-medium whitespace-nowrap">
                <input
                  type="radio"
                  name="list-rule"
                  className="size-[18px] shrink-0 cursor-pointer accent-primary"
                  checked={checked}
                  onChange={() => onChange(startDraft(type))}
                />
                {ruleInfo(type).label}
              </label>
              {checked && <Setting type={type} draft={draft} onChange={onChange} />}
            </div>
          );
        })}
      </fieldset>
      {/* Always there, so the first result is announced too */}
      <RulePreview chosen={isRuleType(draft.type)} rule={draftRule(draft)} />
    </div>
  );
}

function Setting({
  type,
  draft,
  onChange,
}: {
  type: RuleType;
  draft: RuleDraft;
  onChange: (draft: RuleDraft) => void;
}) {
  const errorId = useId();
  const {
    param,
    words: [before, after],
  } = ruleInfo(type);
  if (!param) {
    return <p className="pb-2 text-sm text-muted-foreground sm:pb-0">{before}</p>;
  }

  const invalid = !draftRule(draft);
  const number = draft.value.trim() ? Number(draft.value) : NaN;
  const step = (by: number) => {
    const next = Number.isFinite(number) ? Math.round(number) + by : param.fallback;
    onChange({ type, value: String(Math.min(param.max, Math.max(param.min, next))) });
  };
  // Not `disabled`: at a limit the focused button would lose focus
  const stepButton =
    "size-10 rounded-md p-0 text-foreground aria-disabled:cursor-default aria-disabled:opacity-50 md:size-8";

  return (
    <>
      <div className="ml-auto flex items-center gap-2 pb-2 text-sm wrap-normal text-muted-foreground sm:pb-0">
        <span>{before}</span>
        <span className="flex items-center rounded-lg border border-input">
          <Button
            type="button"
            variant="ghost"
            className={stepButton}
            aria-label={`Fewer: ${param.label}`}
            aria-disabled={number <= param.min}
            onClick={() => step(-(param.step ?? 1))}
          >
            <Minus className="size-3.5" />
          </Button>
          <Input
            type="number"
            inputMode="numeric"
            min={param.min}
            max={param.max}
            aria-label={param.label}
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            value={draft.value}
            onChange={(e) => onChange({ type, value: e.target.value })}
            className="h-10 w-11 [appearance:textfield] border-0 px-0 text-center font-semibold text-foreground shadow-none md:h-8 dark:bg-transparent [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <Button
            type="button"
            variant="ghost"
            className={stepButton}
            aria-label={`More: ${param.label}`}
            aria-disabled={number >= param.max}
            onClick={() => step(param.step ?? 1)}
          >
            <Plus className="size-3.5" />
          </Button>
        </span>
        {after && <span>{after}</span>}
      </div>
      {invalid && (
        <p id={errorId} role="alert" className="basis-full pb-2 text-right text-xs text-destructive">
          {param.label}: a whole number from {param.min} to {param.max}
        </p>
      )}
    </>
  );
}

interface Preview {
  count: number;
  games: { id: string; name: string; image: string | null }[];
}

/** What the rule selects now. Never shows the answer for another rule */
function RulePreview({
  chosen,
  rule,
}: {
  chosen: boolean;
  rule: ReturnType<typeof draftRule>;
}) {
  const key = rule && JSON.stringify(rule);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Preview; error?: unknown } | null>(
    null
  );

  useEffect(() => {
    if (!key) return;
    let stale = false;
    // Not a request for every digit typed
    const timer = setTimeout(() => {
      apiFetch<Preview>("/api/collections/preview", {
        method: "POST",
        body: { rule: JSON.parse(key) },
      }).then(
        (data) => !stale && setResult({ key, data }),
        (error) => !stale && setResult({ key, error })
      );
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [key, attempt]);

  const current = result && result.key === key ? result : null;
  const data = current?.data;
  const more = data ? data.count - data.games.length : 0;

  const error = current?.error;
  const count = data
    ? data.count === 0
      ? "No games match now"
      : `${data.count} ${data.count === 1 ? "game matches" : "games match"} now`
    : "";

  return (
    <div className={cn(chosen && "min-h-28 rounded-xl bg-background p-3")}>
      {/* Only results are announced */}
      <p role="status" className="text-sm font-medium">
        {count}
      </p>
      {chosen && !data && !error && (
        <p className="text-sm font-medium">
          {key ? "Counting games…" : "Enter a number to see the games"}
        </p>
      )}
      {error ? (
        <ErrorNote
          error={error}
          fallback="Could not count the games"
          onRetry={() => {
            setResult(null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : (
        chosen && (
        <div className="mt-2 flex h-[60px] items-end gap-2" aria-busy={!!key && !data}>
          {key && !data
            ? Array.from({ length: 5 }, (_, i) => (
                <span key={i} className="h-full w-11 animate-pulse rounded bg-muted motion-reduce:animate-none" />
              ))
            : data?.games.map((game) => (
                <span key={game.id} className="flex h-full max-w-[60px] min-w-0 flex-1 items-end justify-center">
                  {game.image ? (
                    <Image
                      src={game.image}
                      alt={game.name}
                      title={game.name}
                      width={60}
                      height={60}
                      className="h-auto max-h-full w-auto max-w-full rounded-[3px]"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center overflow-hidden rounded bg-muted p-1 text-center text-[10px] leading-tight break-words">
                      {game.name}
                    </span>
                  )}
                </span>
              ))}
          {more > 0 && (
            <span className="self-center text-sm whitespace-nowrap text-muted-foreground">
              +{more}
            </span>
          )}
        </div>
        )
      )}
    </div>
  );
}
