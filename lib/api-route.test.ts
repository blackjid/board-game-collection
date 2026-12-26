// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { NextResponse } from "next/server";
import { apiRoute, intParam, readJson } from "./api-route";
import { AuthError } from "./http-error";

const post = (body?: string) => new Request("http://localhost", { method: "POST", body });

const route = (error: unknown) =>
  apiRoute("Failed to do it", async (): Promise<NextResponse> => {
    throw error;
  }, "Thing not found")();

describe("apiRoute", () => {
  it.each([
    [new AuthError("Unauthorized"), 401, "Unauthorized"],
    [new AuthError("Forbidden"), 403, "Forbidden"],
    [Object.assign(new Error("gone"), { code: "P2025" }), 404, "Thing not found"],
    [Object.assign(new Error("fk"), { code: "P2003" }), 400, "A referenced record does not exist"],
    [Object.assign(new Error("dup"), { code: "P2002" }), 409, "That already exists"],
  ])("maps %o", async (error, status, message) => {
    const response = await route(error);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: message });
  });

  it("logs anything else and hides it behind a 500", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("secret detail");

    const response = await route(error);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Failed to do it" });
    expect(log).toHaveBeenCalledWith("Failed to do it:", error);
  });
});

describe("readJson", () => {
  it.each(["{", "", "[1]", "null", '"text"'])("rejects %j with 400", async (body) => {
    await expect(readJson(post(body))).rejects.toMatchObject({ status: 400 });
  });

  it("reads a missing body as {} only when optional", async () => {
    await expect(readJson(post(), { optional: true })).resolves.toEqual({});
    await expect(readJson(post("{"), { optional: true })).rejects.toMatchObject({ status: 400 });
  });

  it("rejects an oversized body with 413", async () => {
    const body = JSON.stringify({ name: "é".repeat(100) });
    await expect(readJson(post(body), { maxBytes: 150 })).rejects.toMatchObject({ status: 413 });
    await expect(readJson(post(body))).resolves.toEqual({ name: "é".repeat(100) });
  });
});

describe("intParam", () => {
  const read = (query: string) =>
    intParam(new URLSearchParams(query), "limit", { min: 1, max: 500, fallback: undefined });

  it("caps, and falls back when absent", () => {
    expect(read("limit=20")).toBe(20);
    expect(read("limit=100000")).toBe(500);
    expect(read("")).toBeUndefined();
  });

  it.each(["0", "-1", "abc", "1.5", "1e3"])("rejects limit=%s", (value) => {
    expect(() => read(`limit=${value}`)).toThrow(/limit/);
  });
});
