/** Who may use "Ask", with which model and up to what cost */
import prisma from "./prisma";
import { askEnabled } from "./ai-key";
import { DEFAULT_ASK_SETTINGS, validAskSettings, type AskSettings, type AskStatus } from "./ai-models";
import { monthlyCost } from "./ai-usage";
import { canManageCollection } from "./roles";

const KEY = "ask";

export async function getAskSettings(): Promise<AskSettings> {
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  let stored: unknown = null;
  try {
    stored = JSON.parse(row?.value ?? "null");
  } catch {
    // Unreadable: the defaults
  }
  return { ...DEFAULT_ASK_SETTINGS, ...validAskSettings((stored ?? {}) as Record<string, unknown>) };
}

export async function saveAskSettings(changes: Partial<AskSettings>): Promise<AskSettings> {
  const settings = { ...(await getAskSettings()), ...changes };
  const value = JSON.stringify(settings);
  await prisma.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  return settings;
}

export async function getAskStatus(): Promise<AskStatus> {
  const [settings, used] = await Promise.all([getAskSettings(), monthlyCost()]);
  return { settings, used };
}

/** Whether "Ask" exists for this person: signed in, allowed, and there is a key */
export async function canAsk(user: { role: string } | null): Promise<boolean> {
  if (!user || !askEnabled()) return false;
  const { access } = await getAskSettings();
  return access === "everyone" || canManageCollection(user);
}
