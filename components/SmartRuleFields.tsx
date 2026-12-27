"use client";

import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

const BY_HAND = "manual";

/** The rule as the form holds it: `value` is what is typed */
export interface RuleDraft {
  type: RuleType | typeof BY_HAND | "";
  value: string;
}

export const BY_HAND_DRAFT: RuleDraft = { type: BY_HAND, value: "" };

const startValue = (type: RuleType) => String(ruleInfo(type).param?.fallback ?? "");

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

/** How many games the rule matches now, when it could be counted */
function MatchCount({ rule }: { rule: ReturnType<typeof draftRule> }) {
  const key = rule && JSON.stringify(rule);
  const [result, setResult] = useState<{ key: string; count: number } | null>(null);

  useEffect(() => {
    if (!key) return;
    let stale = false;
    apiFetch<{ count: number }>("/api/collections/preview", {
      method: "POST",
      body: { rule: JSON.parse(key) },
    }).then(
      ({ count }) => !stale && setResult({ key, count }),
      // Only a preview: saving reports what is wrong
      () => {}
    );
    return () => {
      stale = true;
    };
  }, [key]);

  const count = result && result.key === key ? result.count : null;
  return (
    <p role="status" className="min-h-4 text-xs text-muted-foreground">
      {count !== null && `Matches ${count} game${count === 1 ? "" : "s"} now`}
    </p>
  );
}

export function SmartRuleFields({
  draft,
  onChange,
  allowByHand = false,
}: {
  draft: RuleDraft;
  onChange: (draft: RuleDraft) => void;
  /** A new list may also be an ordinary one */
  allowByHand?: boolean;
}) {
  const param = isRuleType(draft.type) ? ruleInfo(draft.type).param : undefined;
  const invalid = !!param && !draftRule(draft);
  const options = [
    ...(allowByHand ? [{ value: BY_HAND, label: "Chosen by hand" }] : []),
    ...Object.entries(SMART_RULES).map(([value, { label }]) => ({ value, label })),
  ];

  return (
    <div className="space-y-2">
      <Label htmlFor="list-rule">Games</Label>
      <Select
        items={options}
        value={draft.type || null}
        onValueChange={(value) => {
          if (value === null) return;
          const type = value as RuleDraft["type"];
          onChange({ type, value: isRuleType(type) ? startValue(type) : "" });
        }}
      >
        <SelectTrigger id="list-rule" className="w-full">
          <SelectValue placeholder="Choose a rule" />
        </SelectTrigger>
        <SelectContent>
          {options.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {param && (
        <>
          <Label htmlFor="list-rule-value">{param.label}</Label>
          <Input
            id="list-rule-value"
            type="number"
            inputMode="numeric"
            min={param.min}
            max={param.max}
            value={draft.value}
            aria-invalid={invalid}
            onChange={(e) => onChange({ ...draft, value: e.target.value })}
          />
          {invalid && (
            <p className="text-xs text-destructive">
              A whole number from {param.min} to {param.max}
            </p>
          )}
        </>
      )}
      {isRuleType(draft.type) && <MatchCount rule={draftRule(draft)} />}
    </div>
  );
}
