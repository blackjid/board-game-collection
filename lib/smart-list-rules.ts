/**
 * The rules a smart ("automatic") list can have, one per list, stored in
 * Collection.autoRuleType and autoRuleConfig. Client-safe: what each rule
 * selects is in lib/smart-lists.ts.
 */
// Not from "./api-route": the browser and server.ts load this, and it needs Next
import { HttpError } from "./http-error";

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(message, 400);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

interface RuleParam {
  key: string;
  label: string;
  min: number;
  max: number;
  /** The form's start value, and what a stored rule without one means */
  fallback: number;
}

interface RuleInfo {
  label: string;
  /** Says something about play history, which is for signed-in users */
  usesPlays: boolean;
  param?: RuleParam;
}

const limit = { key: "limit", label: "Number of games", min: 1, max: 100, fallback: 10 };

export const SMART_RULES = {
  top_played: { label: "Most played", usesPlays: true, param: limit },
  never_played: { label: "Never played", usesPlays: true },
  not_played_recently: {
    label: "Not played lately",
    usesPlays: true,
    param: { key: "months", label: "Months without a play", min: 1, max: 120, fallback: 6 },
  },
  recently_added: { label: "Recently added", usesPlays: false, param: limit },
  quick: {
    label: "Quick games",
    usesPlays: false,
    param: { key: "minutes", label: "Longest play time (minutes)", min: 5, max: 600, fallback: 30 },
  },
  best_at: {
    label: "Best at a player count",
    usesPlays: false,
    param: { key: "players", label: "Players (7 means 7 or more)", min: 1, max: 7, fallback: 2 },
  },
} satisfies Record<string, RuleInfo>;

export type RuleType = keyof typeof SMART_RULES;

export interface SmartRule {
  type: RuleType;
  /** 0 for a rule without a setting */
  value: number;
}

export const isRuleType = (type: unknown): type is RuleType =>
  typeof type === "string" && Object.hasOwn(SMART_RULES, type);

export const ruleInfo = (type: RuleType): RuleInfo => SMART_RULES[type];

export const usesPlays = (type: string | null | undefined) =>
  isRuleType(type) && SMART_RULES[type].usesPlays;

export const isRuleValue = (type: RuleType, value: unknown): value is number => {
  const { param } = ruleInfo(type);
  return (
    !!param && Number.isInteger(value) && (value as number) >= param.min && (value as number) <= param.max
  );
};

/** `{ type, config }` from a request, strictly. Throws a 400 */
export function parseRule(input: unknown): SmartRule {
  check(isObject(input) && isRuleType(input.type), "Unknown smart list rule");
  const type = input.type;
  const config = input.config ?? {};
  check(isObject(config), "Invalid rule settings");
  const { param } = ruleInfo(type);
  check(
    Object.keys(config).every((key) => key === param?.key),
    "Invalid rule settings"
  );
  if (!param) return { type, value: 0 };
  const value = config[param.key];
  check(isRuleValue(type, value), `${param.label}: a whole number from ${param.min} to ${param.max}`);
  return { type, value };
}

/** A stored rule; null when it is unknown or broken */
export function readRule(type: string | null | undefined, config: string | null | undefined): SmartRule | null {
  if (!isRuleType(type)) return null;
  let stored: unknown;
  try {
    stored = JSON.parse(config || "{}");
  } catch {
    return null;
  }
  if (!isObject(stored)) return null;
  const { param } = ruleInfo(type);
  if (!param) return { type, value: 0 };
  const value = stored[param.key] ?? param.fallback;
  return isRuleValue(type, value) ? { type, value } : null;
}

export const ruleConfig = ({ type, value }: SmartRule): Record<string, number> => {
  const { param } = ruleInfo(type);
  return param ? { [param.key]: value } : {};
};

/** The columns a rule is stored in */
export const ruleColumns = (rule: SmartRule) => ({
  autoRuleType: rule.type,
  autoRuleConfig: JSON.stringify(ruleConfig(rule)),
});
