import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ShareListDialog } from "./ListDialogs";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

// A list on a server that does what it is asked, unless told to fail
const server = { isPublic: false, token: null as string | null };
let requests: string[] = [];
/** The request that fails */
let failing = "";
let reachable = true;
let hold: Promise<void> | null = null;

const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
  const method = init?.method ?? "GET";
  const share = url.endsWith("/share");
  const body = init?.body ? JSON.parse(init.body as string) : null;
  const name = share ? `${method} share` : body ? `${method} public=${body.isPublic}` : method;
  const answer = (ok: boolean, json: unknown) => ({ ok, status: ok ? 200 : 500, json: async () => json });

  if (method === "GET") {
    return answer(reachable, { collection: { isPublic: server.isPublic, shareToken: server.token } });
  }
  requests.push(name);
  await hold;
  if (name === failing) return answer(false, { error: `${name} failed` });
  if (!share) server.isPublic = body.isPublic;
  else server.token = method === "POST" ? "new" : null;
  return answer(true, { shareToken: server.token });
});
vi.stubGlobal("fetch", mockFetch);

beforeEach(() => {
  requests = [];
  failing = "";
  reachable = true;
  hold = null;
});

const STATES = {
  none: { isPublic: false, token: null },
  link: { isPublic: false, token: "old" },
  public: { isPublic: true, token: null },
  "public+link": { isPublic: true, token: "old" },
};

const radio = (name: string) => screen.getByRole("radio", { name });
const button = (name: string) => screen.getByRole("button", { name });
const link = () => screen.queryByRole("textbox") as HTMLInputElement | null;
const list = (isPublic: boolean, shareToken: string | null) => ({
  id: "l1",
  name: "Party",
  slug: "party",
  description: null,
  isPublic,
  shareToken,
});

function open(state: keyof typeof STATES, onOpenChange = vi.fn()) {
  Object.assign(server, STATES[state]);
  render(<ShareListDialog open onOpenChange={onOpenChange} list={list(server.isPublic, server.token)} />);
  return onOpenChange;
}

async function saveChoice(name: string) {
  fireEvent.click(radio(name));
  expect(requests).toEqual([]);
  fireEvent.click(button("Save"));
  await waitFor(() => expect(screen.getByRole("group")).toHaveAttribute("aria-busy", "false"));
}

describe("ShareListDialog", () => {
  it.each<[keyof typeof STATES, string, string[]]>([
    ["none", "With the link", ["POST share"]],
    ["none", "Public", ["PATCH public=true"]],
    ["link", "Private", ["DELETE share"]],
    ["link", "Public", ["PATCH public=true"]],
    ["public", "Private", ["PATCH public=false", "DELETE share"]],
    ["public", "With the link", ["PATCH public=false", "POST share"]],
    ["public+link", "Private", ["PATCH public=false", "DELETE share"]],
    ["public+link", "With the link", ["PATCH public=false"]],
  ])("from %s to %s", async (state, choice, expected) => {
    open(state);
    await saveChoice(choice);

    expect(requests).toEqual(expected);
    expect(radio(choice)).toBeChecked();
    expect(button("Done")).toBeInTheDocument();
    if (choice === "Private") expect(link()).toBeNull();
    else expect(link()!.value).toContain(choice === "Public" ? "/lists/party" : "?token=");
  });

  it.each<[keyof typeof STATES, string]>([
    ["none", "Private"],
    ["link", "With the link"],
    ["public", "Public"],
    ["public+link", "Public"],
  ])("from %s, %s again saves nothing", async (state, choice) => {
    const onOpenChange = open(state);
    await waitFor(() => expect(radio(choice)).toHaveFocus());
    fireEvent.click(radio(choice));
    fireEvent.click(button("Done"));
    expect(requests).toEqual([]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it.each<[keyof typeof STATES, string, string, string]>([
    ["public", "Private", "DELETE share", "Private"],
    ["public", "With the link", "POST share", "Private"],
    ["public+link", "Private", "DELETE share", "With the link"],
  ])("from %s to %s, %s failing shows what the server has", async (state, choice, step, left) => {
    open(state);
    failing = step;
    await saveChoice(choice);

    expect(requests).toEqual(["PATCH public=false", step]);
    expect(screen.getByRole("alert")).toHaveTextContent(`${step} failed`);
    expect(radio(left)).toBeChecked();
    expect(button("Done")).toBeInTheDocument();
  });

  it("claims nothing when the list cannot be read back, and saves again", async () => {
    open("public+link");
    failing = "DELETE share";
    reachable = false;
    await saveChoice("Private");

    expect(link()).toBeNull();
    failing = "";
    requests = [];
    fireEvent.click(button("Save"));
    await waitFor(() => expect(button("Done")).toBeInTheDocument());
    expect(requests).toEqual(["PATCH public=false", "DELETE share"]);
  });

  it("shows a link made elsewhere, and Private removes it", async () => {
    Object.assign(server, { isPublic: false, token: "elsewhere" });
    render(<ShareListDialog open onOpenChange={vi.fn()} list={list(false, null)} />);
    await waitFor(() => expect(radio("With the link")).toBeChecked());

    fireEvent.click(radio("Private"));
    expect(screen.getByRole("status")).toHaveTextContent("stop working for everyone");
    expect(link()).toBeNull();
    fireEvent.click(button("Save"));
    await waitFor(() => expect(server.token).toBeNull());
  });

  it("removes a link it never heard of when a public list turns private", async () => {
    reachable = false;
    open("public");
    server.token = "elsewhere";
    await saveChoice("Private");
    expect(server.token).toBeNull();
  });

  it("says when a public list also has a link", () => {
    open("public+link");
    expect(screen.getByRole("status")).toHaveTextContent("A share link for this list also exists");
  });

  it("cannot be closed while saving", async () => {
    let release = () => {};
    hold = new Promise((resolve) => (release = resolve));
    const onOpenChange = open("none");
    fireEvent.click(radio("Public"));
    fireEvent.click(button("Save"));

    fireEvent.click(button("Cancel"));
    fireEvent.click(button("Close"));
    fireEvent.keyDown(radio("Public"), { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();

    release();
    await waitFor(() => expect(button("Done")).toBeInTheDocument());
  });

  it("says Copied only when the clipboard took it", async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error("denied")).mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    open("link");

    fireEvent.click(button("Copy link"));
    expect(await screen.findByRole("alert")).toHaveTextContent("copy it by hand");
    fireEvent.click(button("Copy link"));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });
});
