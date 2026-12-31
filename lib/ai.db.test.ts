// @vitest-environment node
// Settings and limits of "Ask", on a real database
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";
import { DEFAULT_ASK_SETTINGS } from "./ai-models";

vi.unmock("@/lib/prisma");

const MODEL = "gpt-6.2-sol";

let db: TestDb;
let settings: typeof import("./ai-settings");
let usage: typeof import("./ai-usage");

beforeAll(async () => {
  db = await createTestDb();
  [settings, usage] = await Promise.all([import("./ai-settings"), import("./ai-usage")]);
  await db.prisma.user.createMany({
    data: ["mia", "theo"].map((id) => ({ id, email: `${id}@example.com`, passwordHash: "x" })),
  });
});
afterAll(() => db.cleanup());

beforeEach(() => void vi.stubEnv("OPENAI_API_KEY", " "));
afterEach(async () => {
  vi.useRealTimers();
  await db.prisma.aiUsage.deleteMany();
  await db.prisma.appSetting.deleteMany();
});

describe("settings", () => {
  it("start with the defaults, and keep one change among them", async () => {
    expect(await settings.getAskSettings()).toEqual(DEFAULT_ASK_SETTINGS);
    await settings.saveAskSettings({ monthlyLimit: 5 });
    expect(await settings.getAskSettings()).toEqual({ ...DEFAULT_ASK_SETTINGS, monthlyLimit: 5 });
  });

  it.each(["{broken", "null", '{"model":"gone","monthlyLimit":100000,"access":"toString"}'])(
    "fall back to the defaults for %s",
    async (value) => {
      await db.prisma.appSetting.create({ data: { key: "ask", value } });
      expect(await settings.getAskSettings()).toEqual(DEFAULT_ASK_SETTINGS);
    }
  );

  it("decide who can ask, and nobody can without a key", async () => {
    expect(await settings.canAsk({ role: "admin" })).toBe(false);
    vi.stubEnv("OPENAI_API_KEY", "sk-invented");
    expect(await settings.canAsk({ role: "user" })).toBe(true);
    expect(await settings.canAsk(null)).toBe(false);

    await settings.saveAskSettings({ access: "managers" });
    expect(await settings.canAsk({ role: "user" })).toBe(false);
    expect(await settings.canAsk({ role: "manager" })).toBe(true);
  });
});

describe("limits", () => {
  const limits = { model: MODEL, monthlyLimit: 2, dailyQuestions: 2 } as const;
  // $0.90 with Sol
  const large = { input: 400_000, output: 10_000 };
  const small = { input: 10, output: 10 };
  const reserve = (questionId: string | undefined, tokens = small, userId = "mia") =>
    usage.reserveUsage({ userId, questionId, tokens, settings: limits });

  it("price cached tokens apart and round up", () => {
    expect(usage.costOf(MODEL, { input: 1000, cached: 900, output: 100 })).toBe(200 + 90 + 1000);
    expect(usage.costOf("gpt-6-luna", { input: 1, output: 0 })).toBe(1);
  });

  it("refuse what could pass the month's limit, also when asked at once", async () => {
    const results = await Promise.allSettled(["a", "b", "c"].map((id, i) => reserve(id, large, i ? "theo" : "mia")));

    const refused = results.filter((result) => result.status === "rejected");
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toMatchObject({ status: 429 });
    // The refused one left nothing
    expect(await db.prisma.aiUsage.count()).toBe(2);
    expect(await usage.monthlyCost()).toBeCloseTo(1.8);
  });

  it("count what a request really used once it is settled", async () => {
    const id = await reserve("a", large);
    await usage.settleUsage(id, MODEL, { input: 1000, output: 100 });
    expect(await usage.monthlyCost()).toBeCloseTo(0.003);
    await reserve("b", large);
    await reserve("b", large);
  });

  it("count a question once, for each person and day", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-31T23:00:00Z") });
    await reserve("a");
    await reserve("a");
    await reserve("b");
    await expect(reserve("c")).rejects.toThrow("You have asked 2 questions today");
    // The next step of a question under way, other work, and someone else still go
    await reserve("b");
    await reserve(undefined);
    await reserve("c", small, "theo");

    // The next day, which is also the next month
    vi.setSystemTime(new Date("2026-04-01T00:00:00Z"));
    expect(await usage.monthlyCost()).toBe(0);
    await reserve("c");
  });

  it("keep the cost when the person is deleted", async () => {
    await db.prisma.user.create({ data: { id: "gone", email: "gone@example.com", passwordHash: "x" } });
    await reserve("a", large, "gone");
    await db.prisma.user.delete({ where: { id: "gone" } });
    expect(await usage.monthlyCost()).toBeCloseTo(0.9);
  });
});
