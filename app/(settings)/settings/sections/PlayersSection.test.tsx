import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { PlayersSection } from "./PlayersSection";
import { response, stubBrowser, stubFetch } from "@/test/http";
import { pickOption } from "@/test/pick-option";

const players = [
  { id: "a", displayName: "Ann", firstName: "An", lastName: "Lee", playCount: 3 },
  { id: "b", displayName: "Annie", firstName: null, lastName: null, playCount: 1 },
];

beforeEach(() => {
  stubBrowser();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

const openMenu = async (item: string) => {
  fireEvent.click(await screen.findByRole("button", { name: "Actions for Ann" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
};
const calls = (mock: ReturnType<typeof stubFetch>, method: string) =>
  mock.mock.calls.filter(([, init]) => init?.method === method);

describe("PlayersSection", () => {
  it("sends null to clear first and last name", async () => {
    const fetchMock = stubFetch({
      "GET /api/players": response({ players }),
      "PATCH /api/players/a": response({}),
    });
    render(<PlayersSection />, { wrapper: SidebarProvider });

    await openMenu("Edit");
    fireEvent.change(screen.getByLabelText("First Name (optional)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Last Name (optional)"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));

    await waitFor(() => expect(calls(fetchMock, "PATCH")).toHaveLength(1));
    expect(JSON.parse(String(calls(fetchMock, "PATCH")[0][1]?.body))).toEqual({
      displayName: "Ann",
      firstName: null,
      lastName: null,
    });
  });

  it("confirms a merge with both names and the number of plays", async () => {
    const fetchMock = stubFetch({
      "GET /api/players": response({ players }),
      "POST /api/players/a/merge": response({ plays: 3 }),
    });
    render(<PlayersSection />, { wrapper: SidebarProvider });

    await openMenu("Merge into…");
    fireEvent.click(screen.getByRole("combobox", { name: "Merge into" }));
    pickOption(await screen.findByRole("option", { name: /Annie/ }));
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));

    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent(/Merge Ann \(.+\) into Annie/);
    expect(confirm).toHaveTextContent(/3 plays will move from Ann \(.+\) to Annie/);
    expect(confirm).toHaveTextContent("cannot be undone");
    expect(calls(fetchMock, "POST")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    await waitFor(() => expect(calls(fetchMock, "POST")).toHaveLength(1));
    expect(JSON.parse(String(calls(fetchMock, "POST")[0][1]?.body))).toEqual({ intoId: "b" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
