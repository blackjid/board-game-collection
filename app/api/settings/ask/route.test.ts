// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api-auth", () => ({ denyUnlessAdmin: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/ai-settings", () => ({
  getAskStatus: vi.fn().mockResolvedValue({ used: 0 }),
  saveAskSettings: vi.fn(),
}));

import { saveAskSettings } from "@/lib/ai-settings";
import { GET, PATCH } from "./route";

const request = (method: string, body: unknown) =>
  new NextRequest("http://localhost/api/settings/ask", { method, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPENAI_API_KEY", "sk-invented");
});
afterEach(() => vi.unstubAllEnvs());

describe("/api/settings/ask", () => {
  it("saves what is sent", async () => {
    expect((await PATCH(request("PATCH", { monthlyLimit: 20 }))).status).toBe(200);
    expect(saveAskSettings).toHaveBeenCalledWith({ monthlyLimit: 20 });
  });

  it("does not exist without a key on the server", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    expect((await GET()).status).toBe(404);
    expect((await PATCH(request("PATCH", { monthlyLimit: 20 }))).status).toBe(404);
    expect(saveAskSettings).not.toHaveBeenCalled();
  });

  it.each([{ monthlyLimit: 1000 }, { monthlyLimit: "10" }, { model: "other" }, { key: "x" }])(
    "refuses %j",
    async (body) => {
      expect((await PATCH(request("PATCH", body))).status).toBe(400);
      expect(saveAskSettings).not.toHaveBeenCalled();
    }
  );
});
