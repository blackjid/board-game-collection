// Dialogs are real forms: Enter saves once, and only where it should
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ContributorDialog } from "./ContributorDialog";
import { CreateListDialog } from "./ListDialogs";
import { LocationInput } from "./LocationInput";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

Element.prototype.scrollIntoView = vi.fn();
const json = (body: unknown) => new Response(JSON.stringify(body));
/**
 * What a browser does on Enter in a text field (jsdom does not): click the
 * form's first submit button, unless it is disabled
 */
function pressEnter(field: HTMLElement) {
  const submit = (field as HTMLInputElement).form?.querySelector('button[type="submit"]');
  expect(submit).toBeTruthy();
  fireEvent.click(submit!);
}
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const posts = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

afterEach(() => vi.unstubAllGlobals());

describe("Enter in a dialog", () => {
  it("creates the list once, however often it is pressed", async () => {
    // The request stays open: a second Enter must not send another
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<CreateListDialog open onOpenChange={vi.fn()} />);

    type(screen.getByLabelText("Name"), "Party");
    pressEnter(screen.getByLabelText("Name"));
    pressEnter(screen.getByLabelText("Description (optional)"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does nothing without a name", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<CreateListDialog open onOpenChange={vi.fn()} />);

    type(screen.getByLabelText("Name"), "  ");
    pressEnter(screen.getByLabelText("Name"));

    expect(fetchMock).not.toHaveBeenCalled();
  });

  // The search is portaled out of the form, and the trigger is not its submit
  it("keeps the contributor search out of the form", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ players: [] })));
    const onSave = vi.fn(async () => {});
    render(<ContributorDialog open onOpenChange={vi.fn()} description="Azul" onSave={onSave} />);

    fireEvent.click(screen.getByRole("combobox"));
    const search = screen.getByPlaceholderText("Search players...") as HTMLInputElement;
    fireEvent.keyDown(search, { key: "Enter" });

    expect(search.form).toBeNull();
    expect(screen.queryByRole("combobox", { hidden: true, expanded: true })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("saves a location without submitting the form around the dialog", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? json({ location: { id: "1", name: "Home" } })
        : json({ locations: [] })
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", {
      ...navigator,
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: 1, longitude: 2 } } as GeolocationPosition),
      },
    });
    const outer = vi.fn();
    render(
      <form onSubmit={outer}>
        <LocationInput value="" onChange={vi.fn()} />
      </form>
    );

    fireEvent.click(screen.getByTitle(/current location/i));
    const name = await screen.findByLabelText("Location Name");
    type(name, "Home");
    pressEnter(name);

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(outer).not.toHaveBeenCalled();
  });
});
