// The models an admin can choose for "Ask", and the choices around them. Client-safe.

/** Prices in US dollars per million tokens: https://developers.openai.com/api/docs/pricing */
export const AI_MODELS = {
  "gpt-6.2-sol": {
    label: "Sol",
    help: "Balanced. About 5 cents a rules question.",
    price: { input: 2, cached: 0.1, output: 10 },
  },
  "gpt-6.3-astra": {
    label: "Astra",
    help: "The most capable. About 20 cents a rules question.",
    price: { input: 8, cached: 0.4, output: 40 },
  },
  "gpt-6-luna": {
    label: "Luna",
    help: "The cheapest. Under 1 cent a rules question.",
    price: { input: 0.1, cached: 0.01, output: 0.5 },
  },
};

export type AiModel = keyof typeof AI_MODELS;

export const ASK_ACCESS = {
  everyone: "Everyone signed in",
  managers: "Collection managers",
};

export type AskAccess = keyof typeof ASK_ACCESS;

export const MONTHLY_LIMITS = [2, 5, 10, 20, 50];
export const DAILY_QUESTIONS = [10, 30, 100];

export interface AskSettings {
  access: AskAccess;
  model: AiModel;
  /** US dollars, everyone together */
  monthlyLimit: number;
  /** For each person */
  dailyQuestions: number;
}

export const DEFAULT_ASK_SETTINGS: AskSettings = {
  access: "everyone",
  model: "gpt-6.2-sol",
  monthlyLimit: 10,
  dailyQuestions: 30,
};

/** What the settings page shows */
export interface AskStatus {
  settings: AskSettings;
  /** US dollars used this month */
  used: number;
}

const has = (object: object, key: unknown) => typeof key === "string" && Object.hasOwn(object, key);

/** The valid parts of `value`: anything else is left out */
export function validAskSettings(value: Record<string, unknown>): Partial<AskSettings> {
  const { access, model, monthlyLimit, dailyQuestions } = value;
  return {
    ...(has(ASK_ACCESS, access) && { access: access as AskAccess }),
    ...(has(AI_MODELS, model) && { model: model as AiModel }),
    ...(MONTHLY_LIMITS.includes(monthlyLimit as number) && { monthlyLimit: monthlyLimit as number }),
    ...(DAILY_QUESTIONS.includes(dailyQuestions as number) && { dailyQuestions: dailyQuestions as number }),
  };
}
